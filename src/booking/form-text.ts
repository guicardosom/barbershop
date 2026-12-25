// Reads what staff type into the date and time fields (docs/design/15-*, 16-*).
// Pure, so the forms can use it in the browser. The server still validates the
// result with Zod (staff-input.ts).
import { DateTime } from "luxon";

/** "10:45 am", "2pm" or "14:30" as "HH:mm", or null. */
export function parseClockText(value: string): string | null {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?$/i.exec(value.trim());
  if (!match) return null;
  const [, hourText, minuteText, half] = match;
  const minute = Number(minuteText ?? "0");
  let hour = Number(hourText);
  if (minute > 59) return null;
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0);
  } else if (minuteText === undefined || hour > 23) {
    // A bare number says neither morning nor afternoon.
    return null;
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

const DATE_FORMATS = ["LLLL d, yyyy", "LLLL d yyyy", "LLL d, yyyy", "LLL d yyyy", "yyyy-MM-dd"];

/** "January 8, 2027", "Jan 8 2027" or "2027-01-08" as "2027-01-08", or null. */
export function parseDateText(value: string): string | null {
  const text = value.trim().replace(/\s+/g, " ");
  for (const format of DATE_FORMATS) {
    // UTC: only the calendar date matters here.
    const date = DateTime.fromFormat(text, format, { locale: "en", zone: "utc" });
    if (date.isValid) return date.toISODate();
  }
  return null;
}
