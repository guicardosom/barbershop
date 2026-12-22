// The made-up shop's public details, in one place (docs/brand.md).
// Step 5 removes the phone line from the confirmation screen; it only has to
// stop using `phone` here.
export const SHOP = {
  name: "Kingsman Barbershop",
  /** Fictional: 555-0100 to 555-0199 is reserved for fiction in North America. */
  phone: "(416) 555-0123",
  address: "[SHOP ADDRESS], Toronto, ON",
} as const;

/**
 * The shop's usual week, in Toronto time. Weekday: 1 = Monday ... 7 = Sunday.
 * The home page shows it, and the seed builds the barbers' working hours from it.
 */
export const OPENING_HOURS = [
  {
    label: "Tuesday to Friday",
    days: [2, 3, 4, 5],
    periods: [["09:00", "12:00"], ["13:00", "18:00"]],
  },
  { label: "Saturday", days: [6], periods: [["09:00", "12:00"], ["13:00", "16:00"]] },
  { label: "Sunday and Monday", days: [7, 1], periods: [] },
] as const;
