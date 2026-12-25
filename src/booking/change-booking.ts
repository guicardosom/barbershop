// Cancel and reschedule by private link (F7). The manage token is the only way
// in. Both are allowed until 2 hours before the appointment (D-05), checked
// again once the rows are locked. If the barber will be away, both are allowed
// until it starts, and keeping the time skips the booking window (D-96).
//
// Reschedule, per candidate barber, in one transaction: lock the barber's row
// (D-32) -> lock the appointment's row -> check it can still change -> check the
// slot with the same rules as the slot list -> update the same appointment
// (D-41) and queue the email. Cancel locks only the appointment: it frees a
// slot, so no barber lock is needed.
//
// Nothing here logs. Errors that escape carry only a Postgres code.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { PG, pgErrorInfo } from "../db/pg-error";
import { appointments, barbers } from "../db/schema";
import { queueEmail, skipPendingEmails } from "../email/queue";
import { rankBarbers } from "./assign";
import { isSlotFree, shopDay } from "./availability";
import { CHANGE_CUTOFF_HOURS } from "./config";
import { manageTokenHash, TOKEN_SHAPE } from "./manage-token";
import {
  barberDay,
  barberLoads,
  barberOffersService,
  findByManageTokenHash,
  getActiveService,
  lockBarber,
  type Db,
  type Tx,
} from "./queries";
import { retryDeadlock, safeError, type Sleep } from "./transaction";

const token = z.string().regex(TOKEN_SHAPE);
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

// What the page showed, so a stale tab cannot change a booking that has moved
// to another time or barber since.
const current = { currentStartsAt: instant, currentBarberId: z.uuid() };

export const cancelInput = z.object({ token, ...current });

export const rescheduleInput = z.object({
  token,
  ...current,
  /** A barber's id, or "any". */
  barberId: z.union([z.uuid(), z.literal("any")]),
  startsAt: instant,
});

export type ChangeDeps = {
  db: Db;
  /** Injected so tests control the cut-off and the booking window. */
  now: () => Date;
  sleep?: Sleep;
  /** An email about the change was queued (after the commit), to be sent. */
  onEmailQueued?: (emailId: string) => void;
};

type Refusal =
  | "invalid_input"
  /** No booking has this token. */
  | "not_found"
  /** Less than 2 hours away, started, or already marked done or no-show. */
  | "too_late"
  /** The booking moved since this page was loaded. */
  | "changed";

export type CancelResult = { ok: true } | { ok: false; reason: Refusal };

/** Where the booking is after a move, as the move itself saw it. */
export type Moved = { barberId: string; barberName: string; startsAt: Date; endsAt: Date };

export type RescheduleResult =
  | { ok: true; moved: Moved }
  | {
      ok: false;
      reason:
        | Refusal
        | "cancelled"
        /** The service is no longer offered, so only cancelling is left. */
        | "unknown_service"
        | "unknown_barber"
        | "time_not_offered"
        | "slot_taken";
    };

type Appointment = NonNullable<Awaited<ReturnType<typeof findByManageTokenHash>>>;

/** Why this booking cannot be changed now, or null if it can. */
export function changeRefusal(
  appointment: Pick<Appointment, "status" | "startsAt"> & { unavailable?: boolean },
  now: Date,
): "cancelled" | "too_late" | null {
  if (appointment.status === "cancelled") return "cancelled";
  const lead = appointment.startsAt.getTime() - now.getTime();
  const tooLate = appointment.unavailable ? lead <= 0 : lead < CHANGE_CUTOFF_HOURS * 3_600_000;
  return appointment.status !== "booked" || tooLate ? "too_late" : null;
}

/** For the slot list while rescheduling. Undefined unless the token can still move a booking. */
export async function movingBooking(db: Db, rawToken: string | null) {
  if (!rawToken || !TOKEN_SHAPE.test(rawToken)) return undefined;
  const found = await findByManageTokenHash(db, manageTokenHash(rawToken));
  if (!found || found.status !== "booked") return undefined;
  return {
    appointmentId: found.id,
    serviceId: found.serviceId,
    durationMinutes: minutesOf(found),
    // Its barber will be away: its own time stays on offer (D-96).
    keepsStartsAt: found.unavailable ? found.startsAt : undefined,
  };
}

const minutesOf = (a: Pick<Appointment, "startsAt" | "endsAt">) =>
  Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60_000);

export async function cancelBooking(raw: unknown, deps: ChangeDeps): Promise<CancelResult> {
  const parsed = cancelInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const { currentStartsAt, currentBarberId } = parsed.data;
  const hash = manageTokenHash(parsed.data.token);

  try {
    const outcome = await retryDeadlock(
      () =>
        deps.db.transaction(async (tx): Promise<CancelResult & { emailId?: string }> => {
          const found = await findByManageTokenHash(tx, hash, true);
          if (!found) return { ok: false, reason: "not_found" };
          // Already done (a double tap or a retry): succeed, with no second email.
          if (found.status === "cancelled") return { ok: true };
          if (hasMoved(found, currentStartsAt, currentBarberId)) {
            return { ok: false, reason: "changed" };
          }
          // The clock is read here, not before waiting for the lock.
          if (changeRefusal(found, deps.now())) return { ok: false, reason: "too_late" };

          await tx
            .update(appointments)
            .set({ status: "cancelled" })
            .where(eq(appointments.id, found.id));
          await skipPendingEmails(tx, found.id);
          const emailId = await queueEmail(tx, {
            appointmentId: found.id,
            kind: "cancelled",
            startsAt: found.startsAt,
          });
          return { ok: true, emailId };
        }),
      deps.sleep,
    );
    if (!outcome.ok) return outcome;
    if (outcome.emailId) deps.onEmailQueued?.(outcome.emailId);
    return { ok: true };
  } catch (error) {
    throw safeError("Cancelling", error);
  }
}

export async function rescheduleBooking(raw: unknown, deps: ChangeDeps): Promise<RescheduleResult> {
  const parsed = rescheduleInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  try {
    return await reschedule(parsed.data, deps);
  } catch (error) {
    throw safeError("Rescheduling", error);
  }
}

const hasMoved = (found: Appointment, startsAt: Date, barberId: string) =>
  found.startsAt.getTime() !== startsAt.getTime() || found.barberId !== barberId;

async function movedTo(db: Db | Tx, at: Omit<Moved, "barberName">): Promise<Moved> {
  const [barber] = await db
    .select({ name: barbers.name })
    .from(barbers)
    .where(eq(barbers.id, at.barberId));
  return { ...at, barberName: barber.name };
}

type Move = z.output<typeof rescheduleInput>;
type Attempt =
  | { kind: "done"; moved: Moved; emailId?: string }
  /** Already what was asked for. */
  | { kind: "same" }
  | { kind: "refused"; reason: Refusal | "cancelled" }
  | { kind: "busy" }
  | { kind: "not_offered" };

/** Already what was asked for: a double tap or a retry. */
const isAt = (found: Appointment, move: Move) =>
  found.status === "booked" &&
  // Its barber will be away: "any barber" at the same time must still move it.
  !found.unavailable &&
  found.startsAt.getTime() === move.startsAt.getTime() &&
  (move.barberId === "any" || move.barberId === found.barberId);

/** What stops this move, whichever barber is tried. */
function refusalFor(found: Appointment, move: Move, now: Date): Attempt | null {
  if (isAt(found, move)) return { kind: "same" };
  if (found.status === "cancelled") return { kind: "refused", reason: "cancelled" };
  if (hasMoved(found, move.currentStartsAt, move.currentBarberId)) {
    return { kind: "refused", reason: "changed" };
  }
  const reason = changeRefusal(found, now);
  return reason ? { kind: "refused", reason } : null;
}

async function reschedule(move: Move, deps: ChangeDeps): Promise<RescheduleResult> {
  const { db } = deps;
  const hash = manageTokenHash(move.token);
  const now = deps.now();
  const unchanged = async (at: Appointment): Promise<RescheduleResult> => ({
    ok: true,
    moved: await movedTo(db, { barberId: at.barberId, startsAt: at.startsAt, endsAt: at.endsAt }),
  });

  const found = await findByManageTokenHash(db, hash);
  if (!found) return { ok: false, reason: "not_found" };
  const early = refusalFor(found, move, now);
  if (early?.kind === "same") return unchanged(found);
  if (early?.kind === "refused") return { ok: false, reason: early.reason };

  const service = await getActiveService(db, found.serviceId);
  if (!service) return { ok: false, reason: "unknown_service" };

  const day = shopDay(move.startsAt);
  let candidates: string[];
  if (move.barberId === "any") {
    candidates = rankBarbers(await barberLoads(db, service.id, day, found.id));
  } else {
    if (!(await barberOffersService(db, move.barberId, service.id))) {
      return { ok: false, reason: "unknown_barber" };
    }
    candidates = [move.barberId];
  }

  let offered = false;
  for (const barberId of candidates) {
    const attempt = await tryMove(deps, { move, hash, day, barberId });
    if (attempt.kind === "done") {
      if (attempt.emailId) deps.onEmailQueued?.(attempt.emailId);
      return { ok: true, moved: attempt.moved };
    }
    // Another request made the same move first.
    if (attempt.kind === "same") return unchanged((await findByManageTokenHash(db, hash))!);
    if (attempt.kind === "refused") return { ok: false, reason: attempt.reason };
    if (attempt.kind === "busy") offered = true;
  }
  return { ok: false, reason: offered ? "slot_taken" : "time_not_offered" };
}

async function tryMove(
  deps: ChangeDeps,
  args: { move: Move; hash: string; day: { start: Date; end: Date }; barberId: string },
): Promise<Attempt> {
  const { move, hash, day, barberId } = args;
  try {
    return await retryDeadlock(
      () =>
        deps.db.transaction(async (tx): Promise<Attempt> => {
          const current = await findByManageTokenHash(tx, hash);
          if (!current) return { kind: "refused", reason: "not_found" };
          const offers = await lockBarber(tx, barberId, current.serviceId);
          // Read again, now holding the row, so a cancel cannot slip in.
          const found = await findByManageTokenHash(tx, hash, true);
          if (!found) return { kind: "refused", reason: "not_found" };
          // Read the clock now that the rows are held (D-05).
          const now = deps.now();
          const refusal = refusalFor(found, move, now);
          if (refusal) return refusal;
          if (!offers) return { kind: "not_offered" };

          const busy = await barberDay(tx, barberId, day, found.id);
          const durationMinutes = minutesOf(found);
          const keepsTime = found.unavailable && found.startsAt.getTime() === move.startsAt.getTime();
          const slot = { durationMinutes, now, startsAt: move.startsAt, enforceWindow: !keepsTime };
          if (!isSlotFree({ ...busy, ...slot })) {
            const exists = isSlotFree({ hours: busy.hours, timeOff: [], appointments: [], ...slot });
            return { kind: exists ? "busy" : "not_offered" };
          }

          const endsAt = new Date(move.startsAt.getTime() + durationMinutes * 60_000);
          await tx
            .update(appointments)
            .set({ barberId, startsAt: move.startsAt, endsAt })
            .where(eq(appointments.id, found.id));
          // A change of barber alone leaves the reminder for that time valid.
          await skipPendingEmails(tx, found.id, move.startsAt);
          const emailId = await queueEmail(tx, {
            appointmentId: found.id,
            kind: "rescheduled",
            startsAt: move.startsAt,
            previousStartsAt: found.startsAt,
            previousBarberId: found.barberId,
          });
          const moved = await movedTo(tx, { barberId, startsAt: move.startsAt, endsAt });
          return { kind: "done", moved, emailId };
        }),
      deps.sleep,
    );
  } catch (error) {
    const { code } = pgErrorInfo(error);
    if (code === PG.DEADLOCK_DETECTED || code === PG.EXCLUSION_VIOLATION) return { kind: "busy" };
    throw error; // made safe by rescheduleBooking
  }
}
