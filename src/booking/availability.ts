// Free slot calculation (F2). Pure: no database and no clock, so every rule
// can be unit tested. Callers pass "now" in.
//
// Working hours are shop-local wall-clock times. They are turned into UTC
// instants for each date separately, so "9 am" stays 9 am across daylight
// saving (docs/plan.md, "Time").
import { DateTime } from "luxon";
import { MAX_AHEAD, MIN_LEAD, SHOP_ZONE, SLOT_MINUTES } from "./config";

/** One working-hours row. Times are "HH:mm" or "HH:mm:ss", shop-local. */
export type WorkingWindow = { weekday: number; start: string; end: string };

/** A busy period in UTC, half-open: [startsAt, endsAt). */
export type Busy = { startsAt: Date; endsAt: Date };

export type AvailabilityInput = {
  /** Shop-local date, ISO "2027-03-14". */
  date: string;
  /** The barber's working-hours rows (any weekday; others are ignored). */
  hours: WorkingWindow[];
  durationMinutes: number;
  timeOff: Busy[];
  /** Non-cancelled appointments only. */
  appointments: Busy[];
  now: Date;
  /** Apply the booking window. Default true; false for walk-ins. */
  enforceWindow?: boolean;
};

/** The shop-local day containing an instant, as UTC bounds [start, end). */
export function shopDay(instant: Date): { date: string; start: Date; end: Date } {
  const local = DateTime.fromJSDate(instant, { zone: SHOP_ZONE }).startOf("day");
  return {
    date: local.toISODate()!,
    start: local.toJSDate(),
    // plus({ days: 1 }) is calendar math: 23 or 25 hours on DST days.
    end: local.plus({ days: 1 }).toJSDate(),
  };
}

function overlaps(start: number, end: number, busy: Busy[]): boolean {
  return busy.some((b) => start < b.endsAt.getTime() && b.startsAt.getTime() < end);
}

/** Slot starts (UTC) that are free on the date, ascending. */
export function freeSlots(input: AvailabilityInput): Date[] {
  const { date, hours, durationMinutes, timeOff, appointments, now } = input;
  const enforceWindow = input.enforceWindow ?? true;
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) return [];

  const day = DateTime.fromISO(date, { zone: SHOP_ZONE });
  if (!day.isValid) return [];

  const nowLocal = DateTime.fromJSDate(now, { zone: SHOP_ZONE });
  const earliest = nowLocal.plus(MIN_LEAD).toMillis();
  const latest = nowLocal.plus(MAX_AHEAD).toMillis();
  const busy = [...timeOff, ...appointments];
  const durationMs = durationMinutes * 60_000;

  const starts = new Set<number>();
  for (const window of hours) {
    if (window.weekday !== day.weekday) continue;
    const open = DateTime.fromISO(`${date}T${window.start}`, { zone: SHOP_ZONE });
    const close = DateTime.fromISO(`${date}T${window.end}`, { zone: SHOP_ZONE });
    if (!open.isValid || !close.isValid || open >= close) continue;

    // First quarter hour at or after opening, in shop-local time.
    const minute = open.minute % SLOT_MINUTES;
    let slot = open.set({ second: 0, millisecond: 0 });
    if (minute !== 0 || open.second !== 0 || open.millisecond !== 0) {
      slot = slot.plus({ minutes: SLOT_MINUTES - minute });
    }

    // Minute steps are absolute time, so a DST jump never skips or repeats a slot.
    for (; slot.toMillis() + durationMs <= close.toMillis(); slot = slot.plus({ minutes: SLOT_MINUTES })) {
      const start = slot.toMillis();
      if (enforceWindow && (start < earliest || start > latest)) continue;
      if (overlaps(start, start + durationMs, busy)) continue;
      starts.add(start);
    }
  }

  return [...starts].sort((a, b) => a - b).map((ms) => new Date(ms));
}

/** Whether one exact start time is a free slot. Same rules as freeSlots. */
export function isSlotFree(input: Omit<AvailabilityInput, "date"> & { startsAt: Date }): boolean {
  const { startsAt, ...rest } = input;
  const target = startsAt.getTime();
  if (Number.isNaN(target)) return false;
  return freeSlots({ ...rest, date: shopDay(startsAt).date }).some(
    (slot) => slot.getTime() === target,
  );
}
