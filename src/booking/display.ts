// How the booking screens show dates, times and prices. Pure functions, safe to
// run in the browser: every date is worked out in the shop's zone
// (America/Toronto), never the visitor's, so someone booking from another time
// zone sees the same days and times as the shop does.
import { DateTime } from "luxon";
import { MAX_AHEAD, MIN_LEAD, SHOP_ZONE } from "./config";

const shop = (instant: Date) => DateTime.fromJSDate(instant, { zone: SHOP_ZONE }).setLocale("en");
const shopDate = (date: string) => DateTime.fromISO(date, { zone: SHOP_ZONE, locale: "en" });

/** "9:00 a.m.", "12:30 p.m.". Hand-made, so it does not depend on the browser's locale data. */
export function formatTime(instant: Date): string {
  const local = shop(instant);
  const hour = local.hour % 12 === 0 ? 12 : local.hour % 12;
  const minute = String(local.minute).padStart(2, "0");
  return `${hour}:${minute} ${local.hour < 12 ? "a.m." : "p.m."}`;
}

/** "$35" or "$35.50". */
export function formatPrice(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** "Monday, December 21". */
export function formatDayHeading(date: string): string {
  return shopDate(date).toFormat("cccc, LLLL d");
}

/** "Monday, December 21", for the instant's shop day. */
export function formatDayHeadingAt(instant: Date): string {
  return shop(instant).toFormat("cccc, LLLL d");
}

/** "10:15 a.m. – 10:45 a.m." */
export function formatTimeRange(startsAt: Date, endsAt: Date): string {
  return `${formatTime(startsAt)} – ${formatTime(endsAt)}`;
}

/** "Mon, Dec 21 · 10:15 a.m. – 10:45 a.m." */
export function formatWhen(startsAt: Date, endsAt: Date): string {
  return `${shop(startsAt).toFormat("ccc, LLL d")} · ${formatTimeRange(startsAt, endsAt)}`;
}

export type Period = "morning" | "afternoon" | "evening";

export const PERIOD_LABELS: Record<Period, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

/** Before noon is morning, noon to 4:59 p.m. afternoon, 5 p.m. on evening. */
export function periodOf(instant: Date): Period {
  const { hour } = shop(instant);
  if (hour < 12) return "morning";
  return hour < 17 ? "afternoon" : "evening";
}

export type TimeOption = { startsAt: string; start: string; end: string };
export type TimeGroup = { period: Period; label: string; times: TimeOption[] };

/** Groups slot starts (ISO instants, ascending) by period. Empty periods are left out. */
export function groupSlots(slots: string[], durationMinutes: number): TimeGroup[] {
  const groups: TimeGroup[] = [];
  for (const iso of slots) {
    const startsAt = new Date(iso);
    const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
    const period = periodOf(startsAt);
    let group = groups.find((g) => g.period === period);
    if (!group) {
      group = { period, label: PERIOD_LABELS[period], times: [] };
      groups.push(group);
    }
    group.times.push({ startsAt: iso, start: formatTime(startsAt), end: formatTime(endsAt) });
  }
  return groups;
}

/** Today's date in the shop, "2026-12-21", from the given clock (the server's, not the browser's). */
export function shopToday(now: Date): string {
  return shop(now).toISODate()!;
}

/** First and last bookable shop dates: 1 hour from now to 30 days ahead. */
export function bookableDates(now: Date): { first: string; last: string } {
  const local = shop(now);
  return {
    first: local.plus(MIN_LEAD).toISODate()!,
    last: local.plus(MAX_AHEAD).toISODate()!,
  };
}

export type WeekDay = {
  /** "2026-12-21" */
  date: string;
  /** "Mon" */
  weekday: string;
  dayOfMonth: number;
  /** Outside the booking window. Says nothing about free times. */
  disabled: boolean;
};

export type WeekStrip = {
  days: WeekDay[];
  /** "Dec 21 – 27", or "Dec 28 – Jan 3" across months. */
  rangeLabel: string;
  /** A date in the previous week to go to, or null on the first allowed week. */
  previousWeek: string | null;
  /** A date in the next week to go to, or null on the last allowed week. */
  nextWeek: string | null;
};

/** The Monday-to-Sunday week that holds `date`, limited to the booking window. */
export function weekStrip(date: string, now: Date): WeekStrip {
  const { first, last } = bookableDates(now);
  const monday = shopDate(date).minus({ days: shopDate(date).weekday - 1 });
  const sunday = monday.plus({ days: 6 });

  const days = Array.from({ length: 7 }, (_, i) => {
    const day = monday.plus({ days: i });
    const iso = day.toISODate()!;
    return {
      date: iso,
      weekday: day.toFormat("ccc"),
      dayOfMonth: day.day,
      disabled: iso < first || iso > last,
    };
  });

  const previousMonday = monday.minus({ weeks: 1 });
  const nextMonday = monday.plus({ weeks: 1 });
  const previousSunday = previousMonday.plus({ days: 6 }).toISODate()!;
  const previousStart = previousMonday.toISODate()!;
  const nextStart = nextMonday.toISODate()!;

  const sameMonth = monday.month === sunday.month;
  return {
    days,
    rangeLabel: `${monday.toFormat("LLL d")} – ${sameMonth ? sunday.day : sunday.toFormat("LLL d")}`,
    // Land on the first allowed day of the new week, never a disabled one.
    previousWeek: previousSunday < first ? null : previousStart < first ? first : previousStart,
    nextWeek: nextStart > last ? null : nextStart,
  };
}

/** The day before or after, or null at the edge of the booking window. */
export function adjacentDay(date: string, direction: -1 | 1, now: Date): string | null {
  const { first, last } = bookableDates(now);
  const next = shopDate(date).plus({ days: direction }).toISODate()!;
  return next < first || next > last ? null : next;
}
