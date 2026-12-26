// The made-up shop's public details, in one place (docs/brand.md).
/** Customers' details are erased this many days after the visit (D-103). */
export const RETENTION_DAYS = 30;

export const SHOP = {
  name: "Kingsman Barbershop",
  /** Fictional: 555-0100 to 555-0199 is reserved for fiction in North America. */
  phone: "(416) 555-0123",
  phoneHref: "tel:+14165550123",
  address: "123 Example Street, Toronto, ON",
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
