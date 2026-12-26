// The weekly hours form: what it shows and what is wrong with what was typed
// (docs/design/18-barbers-hours-*). Pure, so it runs in the browser; the server
// checks the hours again with Zod (owner/input.ts).
import { formatHours } from "../../../booking/display";
import { parseClockText } from "../../../booking/form-text";
import { OPENING_HOURS } from "../../../lib/shop";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Morning start, morning end, afternoon start, afternoon end, as typed. */
export type DayText = [string, string, string, string];
export type Period = { weekday: number; start: string; end: string };
export type DayError = { message: string; fields: [boolean, boolean, boolean, boolean] };

/** "09:00" as "9:00 am". */
export function formatClock(value: string): string {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** The shop's opening periods that day; none means closed. */
export function shopPeriods(weekday: number) {
  return OPENING_HOURS.filter((row) => (row.days as readonly number[]).includes(weekday)).flatMap((row) =>
    row.periods.map(([start, end]) => ({ start: start as string, end: end as string })),
  );
}

/** Days with more periods than the form's two, so that saving would drop some. */
export function crowdedDays(hours: readonly { weekday: number }[]): number[] {
  const days = [1, 2, 3, 4, 5, 6, 7];
  return days.filter((day) => hours.filter((row) => row.weekday === day).length > 2);
}

/** One day's saved periods in the form's four boxes. */
export function dayText(periods: Period[]): DayText {
  // A single period goes in the half of the day it starts in.
  const [first, second] =
    periods.length === 1 && periods[0].start >= "12:00" ? [undefined, periods[0]] : periods;
  const text = (p: Period | undefined) => (p ? [formatClock(p.start), formatClock(p.end)] : ["", ""]);
  return [...text(first), ...text(second)] as DayText;
}

/** The periods one day's boxes describe, or what is wrong with them. */
export function readDay(weekday: number, typed: DayText): { periods: Period[] } | { error: DayError } {
  const times = typed.map((t) => (t.trim() ? parseClockText(t) : ""));
  const bad = (message: string, fields: boolean[]) => ({
    error: { message, fields: fields as DayError["fields"] },
  });

  // Unreadable, or one end of a period without the other.
  const unreadable = times.map((t, i) => t === null || (t === "" && times[i ^ 1] !== ""));
  if (unreadable.some(Boolean)) return bad("Enter a time like 9:00 am.", unreadable);

  const periods: Period[] = [];
  const halves: number[] = [];
  for (const half of [0, 1]) {
    const [start, end] = [times[half * 2]!, times[half * 2 + 1]!];
    if (!start) continue;
    periods.push({ weekday, start, end });
    halves.push(half);
  }
  const mark = (wrong: Period[]) => [0, 1, 2, 3].map((i) => wrong.some((p) => halves[periods.indexOf(p)] === i >> 1));

  const backwards = periods.filter((p) => p.end <= p.start);
  if (backwards.length > 0) return bad("The end time must be after the start time.", mark(backwards));

  const open = shopPeriods(weekday);
  const outside = periods.filter((p) => !open.some((o) => o.start <= p.start && p.end <= o.end));
  if (outside.length > 0) {
    return bad(`Outside opening hours. The shop is open ${formatHours(open)}.`, mark(outside));
  }

  const [a, b] = periods;
  if (b && a.start < b.end && b.start < a.end) return bad("Morning and afternoon can't overlap.", mark(periods));
  return { periods };
}
