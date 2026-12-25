// Free start times for one shop day (F2, F3), for the time list on step 3 of
// the booking screens. Read only: it never locks anything, so a time shown here
// can still be taken before the customer books. createBooking checks again.
//
// With "any barber", a time is offered when at least one barber who offers the
// service is free then. Nothing here logs.
import { DateTime } from "luxon";
import { z } from "zod";
import { freeSlots, isSlotFree, shopDay } from "./availability";
import { SHOP_ZONE } from "./config";
import {
  barberDay,
  barberOffersService,
  getActiveService,
  listBarbersForService,
  type Db,
} from "./queries";

export const slotsQuery = z.object({
  serviceId: z.uuid(),
  /** A barber's id, or "any". */
  barberId: z.union([z.uuid(), z.literal("any")]),
  /** Shop-local date, "2027-03-14". */
  date: z.iso.date(),
});

export type SlotsResult =
  | { ok: true; slots: Date[] }
  | { ok: false; reason: "invalid_input" | "unknown_service" | "unknown_barber" };

export type SlotsDeps = {
  db: Db;
  /** Injected so tests control the booking window. */
  now: () => Date;
  /**
   * The booking being rescheduled: it does not block its own new time, and it
   * keeps its booked length even if the service's length has changed since.
   */
  moving?: {
    appointmentId: string;
    serviceId: string;
    durationMinutes: number;
    /** Offered if free, even inside the booking window. */
    keepsStartsAt?: Date;
  };
};

export async function listSlots(raw: unknown, deps: SlotsDeps): Promise<SlotsResult> {
  const parsed = slotsQuery.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const { serviceId, barberId, date } = parsed.data;
  const { db, moving } = deps;
  if (moving && moving.serviceId !== serviceId) return { ok: false, reason: "invalid_input" };

  const service = await getActiveService(db, serviceId);
  if (!service) return { ok: false, reason: "unknown_service" };

  let barberIds: string[];
  if (barberId === "any") {
    barberIds = (await listBarbersForService(db, serviceId)).map((b) => b.id);
  } else {
    if (!(await barberOffersService(db, barberId, serviceId))) {
      return { ok: false, reason: "unknown_barber" };
    }
    barberIds = [barberId];
  }

  // Midnight of the shop-local date, as an instant; shopDay turns it into the
  // day's UTC bounds (23 or 25 hours on a daylight saving day).
  const midnight = DateTime.fromISO(date, { zone: SHOP_ZONE }).toJSDate();
  const day = shopDay(midnight);
  const now = deps.now();

  // The pool runs these at the same time: one barber's day is three small reads.
  const perBarber = await Promise.all(
    barberIds.map(async (id) => {
      const busy = await barberDay(db, id, day, moving?.appointmentId);
      const input = {
        date,
        hours: busy.hours,
        timeOff: busy.timeOff,
        appointments: busy.appointments,
        durationMinutes: moving?.durationMinutes ?? service.durationMinutes,
        now,
      };
      const slots = freeSlots(input);
      const keeps = moving?.keepsStartsAt;
      if (
        keeps &&
        keeps > now &&
        shopDay(keeps).date === date &&
        isSlotFree({ ...input, startsAt: keeps, enforceWindow: false })
      ) {
        slots.push(keeps);
      }
      return slots;
    }),
  );

  const starts = new Set<number>();
  for (const slots of perBarber) for (const slot of slots) starts.add(slot.getTime());
  return { ok: true, slots: [...starts].sort((a, b) => a - b).map((ms) => new Date(ms)) };
}
