// Booking rules from docs/plan.md ("Booking rules"). One shop, one time zone.
export const SHOP_ZONE = "America/Toronto";

/** Slots start every 15 minutes, on the quarter hour (shop-local time). */
export const SLOT_MINUTES = 15;

/** Customers book at least this far ahead. Walk-ins are exempt. */
export const MIN_LEAD = { hours: 1 } as const;

/** ...and at most this far ahead, in shop-local calendar days. */
export const MAX_AHEAD = { days: 30 } as const;
