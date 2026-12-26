// Time off (F9). A barber asks and the owner decides; only approved time off
// closes slots (docs/decisions.md, D-94). The shop never cancels a booking:
// approving emails each affected customer who can take their time (D-95).
//
// Every write locks the barber's row first (D-32), then the appointments.
// Nothing here logs. Errors that escape carry only a Postgres code.
import { and, asc, eq, gt, inArray, lt, not } from "drizzle-orm";
import { DateTime } from "luxon";
import { scheduleBarberId, type Staff } from "../auth/staff";
import { appointments, barbers, timeOff, user } from "../db/schema";
import { queueTimeOffRequest } from "../email/queue";
import { SHOP_ZONE } from "./config";
import {
  notify,
  sameBookings,
  upcomingBookings,
  withReplacements,
  type Affected,
} from "./needs-barber";
import { lockBarberRow, needsNewBarber, type Db, type Tx } from "./queries";
import { approveInput, timeOffId, timeOffInput } from "./staff-input";
import { retryDeadlock, safeError, type Sleep } from "./transaction";

export type StaffActor = Pick<Staff, "userId" | "name" | "email" | "role" | "barberId">;

export type StaffDeps = {
  db: Db;
  now: () => Date;
  sleep?: Sleep;
  /** An email was queued (after the commit), to be sent. */
  onEmailQueued?: (emailId: string) => void;
};

export type { Affected };

type Range = { startsAt: Date; endsAt: Date };

type Refusal = { ok: false; reason: "invalid_input" | "forbidden" | "not_found" };
/** The affected bookings are not the ones the screen showed. Nothing was saved. */
type Unconfirmed = { ok: false; reason: "confirm"; affected: Affected[] };

export type RequestResult =
  | { ok: true; id: string; status: "pending" | "approved" }
  | Refusal
  | Unconfirmed
  /** It would have ended already. */
  | { ok: false; reason: "in_past" | "ends_before_start" };

export type ApproveResult =
  | { ok: true }
  | Refusal
  | Unconfirmed
  | { ok: false; reason: "in_past" | "not_pending" };

export type DecideResult = { ok: true } | Refusal | { ok: false; reason: "not_pending" };

/** Shop-local dates and times as instants. Without times, whole days. */
export function timeOffRange(input: {
  fromDate: string;
  toDate: string;
  fromTime?: string;
  toTime?: string;
}): Range {
  const at = (date: string, time?: string) =>
    DateTime.fromISO(time ? `${date}T${time}` : date, { zone: SHOP_ZONE });
  return {
    startsAt: at(input.fromDate, input.fromTime).toJSDate(),
    endsAt: input.toTime
      ? at(input.toDate, input.toTime).toJSDate()
      : // Calendar math: a day can be 23 or 25 hours long.
        at(input.toDate).plus({ days: 1 }).toJSDate(),
  };
}

/**
 * Bookings the range overlaps that do not need a new barber already. With
 * `lock`, their rows are held.
 */
async function affectedBy(
  db: Db | Tx,
  barberId: string,
  range: Range,
  now: Date,
  lock = false,
): Promise<Affected[]> {
  const overlapping = and(
    lt(appointments.startsAt, range.endsAt),
    gt(appointments.endsAt, range.startsAt),
    not(needsNewBarber),
  );
  return withReplacements(db, await upcomingBookings(db, barberId, now, { where: overlapping, lock }), now);
}

/**
 * Runs one transaction that holds the barber's row, then sends what it queued.
 */
async function withBarber<T>(
  what: string,
  deps: StaffDeps,
  barberId: string,
  work: (tx: Tx, queued: string[]) => Promise<T>,
): Promise<T | { ok: false; reason: "not_found" }> {
  try {
    const { result, queued } = await retryDeadlock(async () => {
      const queued: string[] = [];
      const result = await deps.db.transaction(async (tx) => {
        if (!(await lockBarberRow(tx, barberId))) return { ok: false as const, reason: "not_found" as const };
        return work(tx, queued);
      });
      return { result, queued };
    }, deps.sleep);
    for (const emailId of queued) deps.onEmailQueued?.(emailId);
    return result;
  } catch (error) {
    throw safeError(what, error);
  }
}

/**
 * A barber's request waits for the owner, who is emailed. The owner's own entry
 * (for any barber) is approved at once, after the same confirmation as approval.
 */
export async function requestTimeOff(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<RequestResult> {
  const parsed = timeOffInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;
  const barberId = scheduleBarberId(staff as Staff, input.barberId);
  if (!barberId) return { ok: false, reason: "forbidden" };
  const range = timeOffRange(input);
  if (range.endsAt <= range.startsAt) return { ok: false, reason: "ends_before_start" };
  const now = deps.now();
  if (range.endsAt <= now) return { ok: false, reason: "in_past" };
  const status = staff.role === "owner" ? ("approved" as const) : ("pending" as const);

  return withBarber("Saving time off", deps, barberId, async (tx, queued): Promise<RequestResult> => {
    // A double tap or a retry.
    const [same] = await tx
      .select({ id: timeOff.id, status: timeOff.status })
      .from(timeOff)
      .where(
        and(
          eq(timeOff.barberId, barberId),
          eq(timeOff.startsAt, range.startsAt),
          eq(timeOff.endsAt, range.endsAt),
          inArray(timeOff.status, status === "approved" ? ["approved"] : ["pending", "approved"]),
        ),
      );
    if (same) return { ok: true, id: same.id, status: same.status as "pending" | "approved" };

    let affected: Affected[] = [];
    if (status === "approved") {
      affected = await affectedBy(tx, barberId, range, now, true);
      if (!sameBookings(affected, input.seen)) return { ok: false, reason: "confirm", affected };
    }
    const [row] = await tx
      .insert(timeOff)
      .values({ barberId, ...range, reason: input.note ?? null, status })
      .returning({ id: timeOff.id });
    if (status === "approved") {
      queued.push(...(await notify(tx, barberId, affected)));
    } else {
      const owners = await tx.select({ id: user.id }).from(user).where(eq(user.role, "owner"));
      for (const owner of owners) {
        queued.push(
          await queueTimeOffRequest(tx, {
            timeOffId: row.id,
            recipientUserId: owner.id,
            startsAt: range.startsAt,
          }),
        );
      }
    }
    return { ok: true, id: row.id, status };
  });
}

async function findTimeOff(db: Db | Tx, id: string) {
  const [row] = await db
    .select({
      barberId: timeOff.barberId,
      status: timeOff.status,
      startsAt: timeOff.startsAt,
      endsAt: timeOff.endsAt,
    })
    .from(timeOff)
    .where(eq(timeOff.id, id));
  return row;
}

/** What approving a request would affect, for the owner to see first. */
export async function previewApproval(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<{ ok: true; affected: Affected[] } | Refusal> {
  const parsed = timeOffId.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const request = await findTimeOff(deps.db, parsed.data.timeOffId);
  if (!request) return { ok: false, reason: "not_found" };
  return { ok: true, affected: await affectedBy(deps.db, request.barberId, request, deps.now()) };
}

export async function approveTimeOff(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<ApproveResult> {
  const parsed = approveInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { timeOffId: id, seen } = parsed.data;
  const found = await findTimeOff(deps.db, id);
  if (!found) return { ok: false, reason: "not_found" };

  return withBarber("Approving time off", deps, found.barberId, async (tx, queued): Promise<ApproveResult> => {
    // Read again, now that nothing else can change it.
    const request = await findTimeOff(tx, id);
    if (!request) return { ok: false, reason: "not_found" };
    if (request.status === "approved") return { ok: true };
    if (request.status !== "pending") return { ok: false, reason: "not_pending" };
    const now = deps.now();
    if (request.endsAt <= now) return { ok: false, reason: "in_past" };
    const affected = await affectedBy(tx, request.barberId, request, now, true);
    if (!sameBookings(affected, seen)) return { ok: false, reason: "confirm", affected };
    await tx.update(timeOff).set({ status: "approved" }).where(eq(timeOff.id, id));
    queued.push(...(await notify(tx, request.barberId, affected)));
    return { ok: true };
  });
}

export async function refuseTimeOff(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<DecideResult> {
  const parsed = timeOffId.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const id = parsed.data.timeOffId;
  const found = await findTimeOff(deps.db, id);
  if (!found) return { ok: false, reason: "not_found" };

  return withBarber("Refusing time off", deps, found.barberId, async (tx): Promise<DecideResult> => {
    const request = await findTimeOff(tx, id);
    if (!request) return { ok: false, reason: "not_found" };
    if (request.status === "rejected") return { ok: true };
    if (request.status !== "pending") return { ok: false, reason: "not_pending" };
    await tx.update(timeOff).set({ status: "rejected" }).where(eq(timeOff.id, id));
    return { ok: true };
  });
}

/**
 * The owner removes any time off. A barber withdraws their own, unless it has
 * been approved.
 */
export async function removeTimeOff(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<{ ok: true } | Refusal> {
  const parsed = timeOffId.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const id = parsed.data.timeOffId;
  const found = await findTimeOff(deps.db, id);
  if (!found) return { ok: false, reason: "not_found" };
  if (!scheduleBarberId(staff as Staff, found.barberId)) return { ok: false, reason: "forbidden" };

  return withBarber("Removing time off", deps, found.barberId, async (tx) => {
    const current = await findTimeOff(tx, id);
    if (!current) return { ok: false as const, reason: "not_found" as const };
    if (staff.role !== "owner" && current.status === "approved") {
      return { ok: false as const, reason: "forbidden" as const };
    }
    await tx.delete(timeOff).where(eq(timeOff.id, id));
    return { ok: true as const };
  });
}

const listed = {
  id: timeOff.id,
  barberId: timeOff.barberId,
  barberName: barbers.name,
  status: timeOff.status,
  startsAt: timeOff.startsAt,
  endsAt: timeOff.endsAt,
  note: timeOff.reason,
};

/** One barber's time off that has not ended, soonest first. */
export async function listTimeOff(db: Db, barberId: string, now: Date) {
  return db
    .select(listed)
    .from(timeOff)
    .innerJoin(barbers, eq(barbers.id, timeOff.barberId))
    .where(and(eq(timeOff.barberId, barberId), gt(timeOff.endsAt, now)))
    .orderBy(asc(timeOff.startsAt));
}

/** Requests waiting for the owner, soonest first. */
export async function listPendingRequests(db: Db, now: Date) {
  return db
    .select(listed)
    .from(timeOff)
    .innerJoin(barbers, eq(barbers.id, timeOff.barberId))
    .where(and(eq(timeOff.status, "pending"), gt(timeOff.endsAt, now)))
    .orderBy(asc(timeOff.startsAt));
}

/** Every barber's approved time off that has not ended, soonest first. */
export async function listApprovedTimeOff(db: Db, now: Date) {
  return db
    .select(listed)
    .from(timeOff)
    .innerJoin(barbers, eq(barbers.id, timeOff.barberId))
    .where(and(eq(timeOff.status, "approved"), gt(timeOff.endsAt, now)))
    .orderBy(asc(timeOff.startsAt));
}

/** One request, for the owner's review page. */
export async function getTimeOff(db: Db, id: string) {
  if (!timeOffId.safeParse({ timeOffId: id }).success) return undefined;
  const [row] = await db
    .select(listed)
    .from(timeOff)
    .innerJoin(barbers, eq(barbers.id, timeOff.barberId))
    .where(eq(timeOff.id, id));
  return row;
}
