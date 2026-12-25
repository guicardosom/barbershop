// Walk-ins (F9, docs/decisions.md, D-97): added by staff for today, never over
// another appointment. Outside working hours or during time off it asks first,
// because the customer is already in the chair. A walk-in added by mistake can
// be removed; an online booking cannot.
//
// Nothing here logs. Errors that escape carry only a Postgres code.
import { eq } from "drizzle-orm";
import { DateTime } from "luxon";
import { scheduleBarberId, type Staff } from "../auth/staff";
import { PG, pgErrorInfo } from "../db/pg-error";
import { appointments } from "../db/schema";
import { shopDay, withinHours } from "./availability";
import { SHOP_ZONE } from "./config";
import { submissionHash } from "./manage-token";
import {
  barberDay,
  findAppointment,
  findBySubmission,
  getActiveService,
  lockBarber,
  lockBarberRow,
} from "./queries";
import { appointmentId, walkInInput } from "./staff-input";
import type { StaffActor, StaffDeps } from "./time-off";
import { retryDeadlock, safeError } from "./transaction";

export type WalkInResult =
  | { ok: true; id: string }
  | { ok: false; reason: "invalid_input" | "forbidden" | "unavailable" }
  /** This form already added a walk-in, with other details than it has now. */
  | { ok: false; reason: "already_added"; saved: { startsAt: Date; endsAt: Date } }
  /** Another appointment is in the way: `busy`, when it could be read. */
  | { ok: false; reason: "taken"; busy?: { startsAt: Date; endsAt: Date } }
  | {
      ok: false;
      reason: "confirm";
      outsideHours: boolean;
      /** The approved time off it falls in, if any. */
      timeOff: { startsAt: Date; endsAt: Date } | null;
    };

export async function addWalkIn(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<WalkInResult> {
  const parsed = walkInInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;
  const barberId = scheduleBarberId(staff as Staff, input.barberId);
  if (!barberId) return { ok: false, reason: "forbidden" };

  const today = shopDay(deps.now()).date;
  const startsAt = DateTime.fromISO(`${today}T${input.time}`, { zone: SHOP_ZONE }).toJSDate();

  try {
    return await retryDeadlock(
      () =>
        deps.db.transaction(async (tx): Promise<WalkInResult> => {
          // Inactive, or does not do this service.
          if (!(await lockBarber(tx, barberId, input.serviceId))) {
            return { ok: false, reason: "unavailable" };
          }
          const first = await findBySubmission(tx, input.submissionId);
          if (first) {
            if (first.barberId !== barberId) return { ok: false, reason: "invalid_input" };
            const same =
              first.serviceId === input.serviceId &&
              first.startsAt.getTime() === startsAt.getTime() &&
              first.walkInName === (input.name ?? null);
            return same
              ? { ok: true, id: first.id }
              : {
                  ok: false,
                  reason: "already_added",
                  saved: { startsAt: first.startsAt, endsAt: first.endsAt },
                };
          }
          const service = await getActiveService(tx, input.serviceId);
          if (!service) return { ok: false, reason: "unavailable" };

          const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);
          const day = await barberDay(tx, barberId, shopDay(startsAt));
          const overlaps = (busy: { startsAt: Date; endsAt: Date }) =>
            startsAt < busy.endsAt && busy.startsAt < endsAt;
          const busy = day.appointments.find(overlaps);
          if (busy) return { ok: false, reason: "taken", busy };
          const outsideHours = !withinHours(day.hours, startsAt, endsAt);
          const timeOff = day.timeOff.find(overlaps) ?? null;
          if ((outsideHours || timeOff) && !input.confirmed) {
            return { ok: false, reason: "confirm", outsideHours, timeOff };
          }

          const [row] = await tx
            .insert(appointments)
            .values({
              barberId,
              serviceId: service.id,
              source: "walk_in",
              walkInName: input.name ?? null,
              startsAt,
              endsAt,
              priceCents: service.priceCents,
              submissionHash: submissionHash(input.submissionId),
            })
            .returning({ id: appointments.id });
          return { ok: true, id: row.id };
        }),
      deps.sleep,
    );
  } catch (error) {
    const { code } = pgErrorInfo(error);
    if (code === PG.EXCLUSION_VIOLATION) return { ok: false, reason: "taken" };
    throw safeError("Adding the walk-in", error);
  }
}

export type RemoveWalkInResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "forbidden" | "not_found" | "not_walk_in" };

/** Marks it cancelled, which frees the time. The app never deletes appointments. */
export async function removeWalkIn(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<RemoveWalkInResult> {
  const parsed = appointmentId.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const id = parsed.data.appointmentId;
  try {
    const found = await findAppointment(deps.db, id);
    if (!found) return { ok: false, reason: "not_found" };
    if (!scheduleBarberId(staff as Staff, found.barberId)) return { ok: false, reason: "forbidden" };
    if (found.source !== "walk_in") return { ok: false, reason: "not_walk_in" };
    return await retryDeadlock(
      () =>
        deps.db.transaction(async (tx): Promise<RemoveWalkInResult> => {
          await lockBarberRow(tx, found.barberId);
          await tx.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, id));
          return { ok: true };
        }),
      deps.sleep,
    );
  } catch (error) {
    throw safeError("Removing the walk-in", error);
  }
}
