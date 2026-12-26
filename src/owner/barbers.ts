// The owner's barbers, the services they do and their weekly hours (F10).
// Deactivated, never deleted (D-35).
//
// A change that would leave booked visits without a barber is shown first and
// saved only as shown; those customers are then offered another barber (D-99).
// Each write locks the barber's row first (D-32), then the appointments.
import { and, asc, desc, eq, gt, inArray, not, notInArray, sql } from "drizzle-orm";
import { deleteBarberAccount, type DeleteResult } from "../auth/accounts";
import {
  notify,
  sameBookings,
  upcomingBookings,
  withReplacements,
  type Affected,
} from "../booking/needs-barber";
import { lockBarberRow, needsNewBarber, type Db, type Tx } from "../booking/queries";
import type { StaffActor, StaffDeps } from "../booking/time-off";
import { retryDeadlock, safeError } from "../booking/transaction";
import { appointments, barberServices, barbers, services, workingHours } from "../db/schema";
import { crowdedDays } from "./crowded-days";
import {
  barberActiveInput,
  barberHoursInput,
  barberLoginInput,
  barberNameInput,
  barberServicesInput,
  newBarberInput,
} from "./input";
import { inTransaction, lockNames, type Refusal } from "./write";

/** The affected bookings are not the ones the screen showed. Nothing was saved. */
type Unconfirmed = { ok: false; reason: "confirm"; affected: Affected[] };

export type BarberChangeResult =
  /** `affected` are the bookings whose customers were just emailed. */
  { ok: true; affected: Affected[] } | Refusal | Unconfirmed;

export type SaveBarberResult =
  | { ok: true; id: string }
  | Refusal
  | { ok: false; reason: "duplicate_name" };

/** Active barbers first, so former ones do not get in the way. By name within each. */
export async function listBarbers(db: Db) {
  return db
    .select({ id: barbers.id, name: barbers.name, active: barbers.active })
    .from(barbers)
    .orderBy(desc(barbers.active), asc(barbers.name));
}

/** One barber with their services and week, or undefined. */
export async function getBarber(db: Db, id: string) {
  if (!barberActiveInput.shape.barberId.safeParse(id).success) return undefined;
  const [barber] = await db
    .select({ id: barbers.id, name: barbers.name, active: barbers.active })
    .from(barbers)
    .where(eq(barbers.id, id));
  if (!barber) return undefined;
  const does = await db
    .select({ serviceId: barberServices.serviceId })
    .from(barberServices)
    .where(eq(barberServices.barberId, id));
  const hours = await db
    .select({ weekday: workingHours.weekday, start: workingHours.startTime, end: workingHours.endTime })
    .from(workingHours)
    .where(eq(workingHours.barberId, id))
    .orderBy(asc(workingHours.weekday), asc(workingHours.startTime));
  return {
    ...barber,
    serviceIds: does.map((d) => d.serviceId),
    // Postgres gives "09:00:00"; the forms send "09:00".
    hours: hours.map((h) => ({ weekday: h.weekday, start: h.start.slice(0, 5), end: h.end.slice(0, 5) })),
  };
}

async function nameTaken(tx: Tx, name: string, exceptId?: string) {
  const rows = await tx
    .select({ id: barbers.id })
    .from(barbers)
    .where(
      and(
        sql`lower(${barbers.name}) = lower(${name})`,
        exceptId ? notInArray(barbers.id, [exceptId]) : undefined,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** A new barber has no services or hours yet, so no slots until they are set. */
export async function createBarber(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<SaveBarberResult> {
  const parsed = newBarberInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };

  return inTransaction("Adding the barber", deps, async (tx): Promise<SaveBarberResult> => {
    await lockNames(tx, "barbers");
    if (await nameTaken(tx, parsed.data.name)) return { ok: false, reason: "duplicate_name" };
    const [row] = await tx.insert(barbers).values(parsed.data).returning({ id: barbers.id });
    return { ok: true, id: row.id };
  });
}

/** The name on their login stays: the app cannot update "user". */
export async function renameBarber(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<SaveBarberResult> {
  const parsed = barberNameInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { barberId, name } = parsed.data;

  return inTransaction("Renaming the barber", deps, async (tx): Promise<SaveBarberResult> => {
    await lockNames(tx, "barbers");
    if (!(await lockBarberRow(tx, barberId))) return { ok: false, reason: "not_found" };
    if (await nameTaken(tx, name, barberId)) return { ok: false, reason: "duplicate_name" };
    await tx.update(barbers).set({ name }).where(eq(barbers.id, barberId));
    return { ok: true, id: barberId };
  });
}

/** Any booked visit that has not ended, walk-ins included. */
export async function hasVisitsAhead(db: Db, barberId: string, now: Date): Promise<boolean> {
  const rows = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(eq(appointments.barberId, barberId), eq(appointments.status, "booked"), gt(appointments.endsAt, now)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Who would be offered another barber if this one stopped being booked, for the
 * screens that ask before anything is tried. Changes nothing.
 */
export async function previewRemoval(db: Db, barberId: string, now: Date): Promise<Affected[]> {
  const rows = await upcomingBookings(db, barberId, now, { where: not(needsNewBarber) });
  return withReplacements(db, rows, now);
}

/** Thrown to roll the change back. */
class Unshown extends Error {
  constructor(readonly affected: Affected[]) {
    super("The affected bookings were not shown.");
  }
}

/**
 * Runs `change` and offers another barber to the bookings it newly affects.
 * The barber's row must be locked already. Throws Unshown, undoing everything,
 * if any of them was not on the screen.
 */
async function applyAndNotify(
  tx: Tx,
  barberId: string,
  seen: string[],
  now: Date,
  change: () => Promise<void>,
): Promise<{ affected: Affected[]; queued: string[] }> {
  // Held so a cancel cannot slip in between the two looks.
  await upcomingBookings(tx, barberId, now, { lock: true });
  const needing = () => upcomingBookings(tx, barberId, now, { where: needsNewBarber });
  const before = new Set((await needing()).map((a) => a.id));
  await change();
  const newly = (await needing()).filter((a) => !before.has(a.id));
  const affected = await withReplacements(tx, newly, now);
  if (affected.length > 0 && !sameBookings(affected, seen)) throw new Unshown(affected);
  return { affected, queued: await notify(tx, barberId, affected) };
}

async function changeBarber(
  what: string,
  deps: StaffDeps,
  barberId: string,
  seen: string[],
  change: (tx: Tx) => Promise<void>,
): Promise<BarberChangeResult> {
  try {
    const { result, queued } = await retryDeadlock(
      () =>
        deps.db.transaction(async (tx) => {
          if (!(await lockBarberRow(tx, barberId))) {
            return { result: { ok: false as const, reason: "not_found" as const }, queued: [] };
          }
          const { affected, queued } = await applyAndNotify(tx, barberId, seen, deps.now(), () => change(tx));
          return { result: { ok: true as const, affected }, queued };
        }),
      deps.sleep,
    );
    for (const emailId of queued) deps.onEmailQueued?.(emailId);
    return result;
  } catch (error) {
    if (error instanceof Unshown) return { ok: false, reason: "confirm", affected: error.affected };
    throw safeError(what, error);
  }
}

export async function setBarberActive(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<BarberChangeResult> {
  const parsed = barberActiveInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { barberId, active, seen } = parsed.data;

  return changeBarber("Saving the barber", deps, barberId, seen, async (tx) => {
    await tx.update(barbers).set({ active }).where(eq(barbers.id, barberId));
  });
}

/**
 * Sets which active services the barber does. What they did of an inactive
 * service is kept, for when it comes back.
 */
export async function setBarberServices(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<BarberChangeResult> {
  const parsed = barberServicesInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { barberId, serviceIds, seen } = parsed.data;

  const offered = await deps.db.select({ id: services.id }).from(services).where(eq(services.active, true));
  const active = offered.map((s) => s.id);
  if (!serviceIds.every((id) => active.includes(id))) return { ok: false, reason: "invalid_input" };

  return changeBarber("Saving the barber's services", deps, barberId, seen, async (tx) => {
    // Read again and held: one deactivated meanwhile must keep its barbers.
    const still = await tx.select({ id: services.id }).from(services).where(eq(services.active, true)).for("share");
    const dropped = still.map((s) => s.id).filter((id) => !serviceIds.includes(id));
    if (dropped.length > 0) {
      await tx
        .delete(barberServices)
        .where(and(eq(barberServices.barberId, barberId), inArray(barberServices.serviceId, dropped)));
    }
    if (serviceIds.length > 0) {
      await tx
        .insert(barberServices)
        .values(serviceIds.map((serviceId) => ({ barberId, serviceId })))
        .onConflictDoNothing();
    }
  });
}

/** Replaces the barber's whole week. */
export async function setBarberHours(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<BarberChangeResult> {
  const parsed = barberHoursInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { barberId, hours, seen } = parsed.data;
  // The form shows two periods a day, so it would delete a third unseen. No
  // save creates one any more.
  const saved = await deps.db
    .select({ weekday: workingHours.weekday })
    .from(workingHours)
    .where(eq(workingHours.barberId, barberId));
  if (crowdedDays(saved).length > 0) return { ok: false, reason: "invalid_input" };

  return changeBarber("Saving the hours", deps, barberId, seen, async (tx) => {
    await tx.delete(workingHours).where(eq(workingHours.barberId, barberId));
    if (hours.length > 0) {
      await tx.insert(workingHours).values(
        hours.map(({ weekday, start, end }) => ({ barberId, weekday, startTime: start, endTime: end })),
      );
    }
  });
}

type Deleted = Extract<DeleteResult, { status: "deleted" }>;

export type DeleteLoginResult =
  | Exclude<DeleteResult, Deleted>
  /** `affected` are the bookings whose customers were just emailed. */
  | (Deleted & { affected: Affected[] })
  | Exclude<Refusal, { reason: "not_found" }> | Unconfirmed;

/** Deleting a barber's login also hides them, so it offers as deactivating does. */
export async function deleteBarberLogin(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<DeleteLoginResult> {
  const parsed = barberLoginInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { userId, seen } = parsed.data;

  let queued: string[] = [];
  let affected: Affected[] = [];
  let unshown: Affected[] | undefined;
  try {
    const result = await deleteBarberAccount(deps.db, userId, deps.now(), async (tx, barberId, hide) => {
      try {
        ({ affected, queued } = await applyAndNotify(tx, barberId, seen, deps.now(), hide));
      } catch (error) {
        // deleteBarberAccount strips errors down to a code, so keep the list here.
        if (error instanceof Unshown) unshown = error.affected;
        throw error;
      }
    });
    if (result.status !== "deleted") return result;
    for (const emailId of queued) deps.onEmailQueued?.(emailId);
    return { ...result, affected };
  } catch (error) {
    if (unshown) return { ok: false, reason: "confirm", affected: unshown };
    throw error;
  }
}
