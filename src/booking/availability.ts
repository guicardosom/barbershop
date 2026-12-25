// Free slot calculation (F2). Pure: no database and no clock, so every rule
// can be unit tested. Callers pass "now" in.
//
// Working hours are shop-local wall-clock times. They are turned into UTC
// instants for each date separately, so "9 am" stays 9 am across daylight
// saving (docs/decisions.md, D-26).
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
  /** Appointments that hold their time: not cancelled or no-show. */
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

/**
 * The date's working-hours rows as shop-local periods, with rows that touch or
 * overlap merged: 09:00-10:00 and 10:00-11:00 are one period, so a service can
 * run across 10:00. Only a real gap between rows is a break.
 */
function openPeriods(
  date: string,
  weekday: number,
  hours: WorkingWindow[],
): { open: DateTime; close: DateTime }[] {
  const periods = hours
    .filter((window) => window.weekday === weekday)
    .map((window) => ({
      open: DateTime.fromISO(`${date}T${window.start}`, { zone: SHOP_ZONE }),
      close: DateTime.fromISO(`${date}T${window.end}`, { zone: SHOP_ZONE }),
    }))
    .filter(({ open, close }) => open.isValid && close.isValid && open < close)
    .sort((a, b) => a.open.toMillis() - b.open.toMillis());

  const merged: { open: DateTime; close: DateTime }[] = [];
  for (const period of periods) {
    const last = merged.at(-1);
    if (last && period.open <= last.close) {
      if (period.close > last.close) last.close = period.close;
    } else {
      merged.push({ ...period });
    }
  }
  return merged;
}

/** Whether [startsAt, endsAt) lies inside one working period of that shop day. */
export function withinHours(hours: WorkingWindow[], startsAt: Date, endsAt: Date): boolean {
  const { date } = shopDay(startsAt);
  const { weekday } = DateTime.fromISO(date, { zone: SHOP_ZONE });
  return openPeriods(date, weekday, hours).some(
    ({ open, close }) => open.toMillis() <= startsAt.getTime() && endsAt.getTime() <= close.toMillis(),
  );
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
  for (const { open, close } of openPeriods(date, day.weekday, hours)) {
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
