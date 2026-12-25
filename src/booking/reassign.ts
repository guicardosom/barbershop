// The owner gives a booking that needs a new barber to someone free, at the
// same time, after trying to reach the customer (docs/decisions.md, D-95). The
// customer is emailed. Another time is the customer's choice, by their link.
import { eq } from "drizzle-orm";
import { PG, pgErrorInfo } from "../db/pg-error";
import { appointments } from "../db/schema";
import { queueEmail, skipPendingEmails } from "../email/queue";
import { isSlotFree, shopDay } from "./availability";
import { barberDay, findAppointment, lockBarber } from "./queries";
import { reassignInput } from "./staff-input";
import type { StaffActor, StaffDeps } from "./time-off";
import { retryDeadlock, safeError } from "./transaction";

export type ReassignResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "invalid_input"
        | "forbidden"
        | "not_found"
        /** It moved, was cancelled, started, or its barber is back. */
        | "not_needed"
        | "unavailable"
        | "taken";
    };

export async function reassignBooking(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<ReassignResult> {
  const parsed = reassignInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { appointmentId: id, barberId, currentStartsAt, currentBarberId } = parsed.data;

  try {
    const { result, emailId } = await retryDeadlock(
      () =>
        deps.db.transaction(
          async (tx): Promise<{ result: ReassignResult; emailId?: string }> => {
            const refuse = (reason: "not_found" | "not_needed" | "unavailable" | "taken") => ({
              result: { ok: false as const, reason },
            });
            const found = await findAppointment(tx, id);
            if (!found) return refuse("not_found");
            // A walk-in has no customer to tell.
            if (found.source !== "online") return refuse("not_needed");
            const sameTime = (at: Date) => at.getTime() === currentStartsAt.getTime();
            // A double tap or a retry.
            if (found.barberId === barberId && found.status === "booked" && sameTime(found.startsAt)) {
              return { result: { ok: true } };
            }
            const offers = await lockBarber(tx, barberId, found.serviceId);
            const current = await findAppointment(tx, id, true);
            const now = deps.now();
            if (
              current.barberId !== currentBarberId ||
              !sameTime(current.startsAt) ||
              current.status !== "booked" ||
              current.startsAt <= now ||
              !current.unavailable
            ) {
              return refuse("not_needed");
            }
            if (!offers) return refuse("unavailable");

            const day = await barberDay(tx, barberId, shopDay(current.startsAt), id);
            const free = isSlotFree({
              ...day,
              startsAt: current.startsAt,
              durationMinutes: Math.round((current.endsAt.getTime() - current.startsAt.getTime()) / 60_000),
              now,
              enforceWindow: false,
            });
            if (!free) return refuse("taken");

            await tx.update(appointments).set({ barberId }).where(eq(appointments.id, id));
            await skipPendingEmails(tx, id, current.startsAt);
            const emailId = await queueEmail(tx, {
              appointmentId: id,
              kind: "rescheduled",
              startsAt: current.startsAt,
              previousStartsAt: current.startsAt,
              previousBarberId: current.barberId,
            });
            return { result: { ok: true }, emailId };
          },
        ),
      deps.sleep,
    );
    if (emailId) deps.onEmailQueued?.(emailId);
    return result;
  } catch (error) {
    if (pgErrorInfo(error).code === PG.EXCLUSION_VIOLATION) return { ok: false, reason: "taken" };
    throw safeError("Moving the booking", error);
  }
}
