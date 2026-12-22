// What the home page says about opening hours. Pure functions, always in Toronto
// time. They follow the usual week in shop.ts only: there are no holiday closures.
import { DateTime } from "luxon";
import { SHOP_ZONE } from "../booking/config";
import { OPENING_HOURS } from "./shop";

/**
 * "09:00" as "9 a.m.", "12:30" as "12:30 p.m.". String work only: building a
 * date for it would read the clock, which stops the page being prerendered.
 */
function shortTime(time: string): string {
  const [hours, minutes] = time.split(":");
  const hour = Number(hours) % 12 || 12;
  const half = Number(hours) < 12 ? "a.m." : "p.m.";
  return `${hour}${minutes === "00" ? "" : `:${minutes}`} ${half}`;
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
const periodsOn = (weekday: number) =>
  OPENING_HOURS.find((row) => (row.days as readonly number[]).includes(weekday))?.periods ?? [];

export function openingHourRows(): { label: string; ranges: string[] }[] {
  return OPENING_HOURS.map(({ label, periods }) => ({
    label,
    ranges: periods.map(([start, end]) => `${shortTime(start)} to ${shortTime(end)}`),
  }));
}

/** The status line, split so the first words can be bold. */
export type ShopStatus = { open: boolean; lead: string; rest: string };

export function shopStatus(now: Date): ShopStatus {
  const local = DateTime.fromJSDate(now, { zone: SHOP_ZONE }).setLocale("en");
  // "HH:mm" strings compare in time order.
  const time = local.toFormat("HH:mm");
  const today = periodsOn(local.weekday);

  const current = today.find(([start, end]) => start <= time && time < end);
  if (current) return { open: true, lead: "Open now", rest: `, until ${shortTime(current[1])}` };

  const later = today.find(([start]) => time < start);
  if (later) {
    const atLunch = today.some(([, end]) => end <= time);
    return atLunch
      ? { open: false, lead: "Closed for lunch", rest: `, back at ${shortTime(later[0])}` }
      : { open: false, lead: "Closed", rest: `, opens today at ${shortTime(later[0])}` };
  }

  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = local.plus({ days: ahead });
    const [first] = periodsOn(day.weekday);
    if (first) {
      return {
        open: false,
        lead: "Closed",
        rest: `, opens ${day.toFormat("cccc")} at ${shortTime(first[0])}`,
      };
    }
  }
  throw new Error("OPENING_HOURS has no open day");
}
