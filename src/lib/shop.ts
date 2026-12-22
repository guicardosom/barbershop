// The made-up shop's public details, in one place (docs/brand.md).
// Step 5 removes the phone line from the confirmation screen; it only has to
// stop using `phone` here.
export const SHOP = {
  name: "Kingsman Barbershop",
  /** Fictional: 555-0100 to 555-0199 is reserved for fiction in North America. */
  phone: "(416) 555-0123",
  address: "[SHOP ADDRESS], Toronto, ON",
} as const;
