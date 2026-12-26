// Reads what the owner types into the service form. Pure, so it runs in the
// browser; the server checks the numbers again with Zod (owner/input.ts).

/** "35", "35.5" or "$35.50" as cents, or null if it is not a price up to $1,000. */
export function parsePriceText(value: string): number | null {
  const match = /^\$?\s*(\d{1,4})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= 100_000 ? cents : null;
}

/** Whole minutes from 5 to 240, or null. */
export function parseMinutesText(value: string): number | null {
  if (!/^\d{1,3}$/.test(value.trim())) return null;
  const minutes = Number(value);
  return minutes >= 5 && minutes <= 240 ? minutes : null;
}
