// Marking a visit done or no-show, and undoing it (F9). Only once it has
// started. A no-show frees its time (D-93), so undoing one is refused if
// something else fills it now.
import { eq } from "drizzle-orm";
import { scheduleBarberId, type Staff } from "../auth/staff";
import { PG, pgErrorInfo } from "../db/pg-error";
import { appointments } from "../db/schema";
import { findAppointment, lockBarberRow } from "./queries";
import { markInput } from "./staff-input";
import type { StaffActor, StaffDeps } from "./time-off";
import { retryDeadlock, safeError } from "./transaction";

export type MarkResult =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid_input" | "forbidden" | "not_found" | "too_early" | "time_taken" | "changed";
    };

export async function markVisit(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<MarkResult> {
  const parsed = markInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const { appointmentId: id, status } = parsed.data;
  try {
    const found = await findAppointment(deps.db, id);
    if (!found) return { ok: false, reason: "not_found" };
    if (!scheduleBarberId(staff as Staff, found.barberId)) return { ok: false, reason: "forbidden" };
    return await retryDeadlock(
      () =>
        deps.db.transaction(async (tx): Promise<MarkResult> => {
          await lockBarberRow(tx, found.barberId);
          const current = await findAppointment(tx, id, true);
          // Moved to someone else a moment ago.
          if (current.barberId !== found.barberId) return { ok: false, reason: "changed" };
          if (current.status === "cancelled") return { ok: false, reason: "not_found" };
          if (current.startsAt > deps.now()) return { ok: false, reason: "too_early" };
          await tx.update(appointments).set({ status }).where(eq(appointments.id, id));
          return { ok: true };
        }),
      deps.sleep,
    );
  } catch (error) {
    if (pgErrorInfo(error).code === PG.EXCLUSION_VIOLATION) return { ok: false, reason: "time_taken" };
    throw safeError("Marking the visit", error);
  }
}
