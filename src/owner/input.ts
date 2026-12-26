// What the owner's forms send, checked again on the server. No server code
// here, so the forms can reuse it.
import { z } from "zod";
import { OPENING_HOURS } from "../lib/shop";

const name = z.string().trim().min(1, "Enter a name.").max(60, "Use 60 characters or fewer.");
/** The affected bookings (or customer rows) the screen showed. */
const seen = z.array(z.uuid()).max(10_000).default([]);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time, like 14:30.");

const serviceFields = {
  name,
  durationMinutes: z
    .int()
    .min(5, "A service takes at least 5 minutes.")
    .max(240, "A service takes at most 4 hours."),
  priceCents: z.int().min(0, "Enter a price.").max(100_000, "Enter a price up to $1,000."),
};

export const newServiceInput = z.object(serviceFields);
export const serviceInput = z.object({ serviceId: z.uuid(), ...serviceFields });
export const serviceActiveInput = z.object({ serviceId: z.uuid(), active: z.boolean() });

export const newBarberInput = z.object({ name });
export const barberNameInput = z.object({ barberId: z.uuid(), name });
export const barberActiveInput = z.object({ barberId: z.uuid(), active: z.boolean(), seen });
export const barberServicesInput = z.object({
  barberId: z.uuid(),
  serviceIds: z.array(z.uuid()).max(100),
  seen,
});
export const barberLoginInput = z.object({ userId: z.string().min(1).max(100), seen });

/** Whether the period fits inside one opening period of that weekday (D-100). */
function withinOpening({ weekday, start, end }: { weekday: number; start: string; end: string }) {
  return OPENING_HOURS.some(
    (row) =>
      (row.days as readonly number[]).includes(weekday) &&
      row.periods.some(([open, close]) => open <= start && end <= close),
  );
}

const period = z
  .object({ weekday: z.int().min(1).max(7), start: time, end: time })
  .refine((p) => p.start < p.end, { path: ["end"], error: "The end must be after the start." })
  .refine(withinOpening, { path: ["start"], error: "Stay within the shop's opening hours." });

export const barberHoursInput = z.object({
  barberId: z.uuid(),
  /** The whole week: a day with no period is a day off. */
  hours: z
    .array(period)
    .max(28)
    .refine(
      (rows) =>
        rows.every((a, i) =>
          rows.every((b, j) => i === j || a.weekday !== b.weekday || a.end <= b.start || b.end <= a.start),
        ),
      "Two periods on one day overlap.",
    )
    // The form has two boxes a day: a third period would be lost on the next save.
    .refine((rows) => rows.every((a) => rows.filter((b) => b.weekday === a.weekday).length <= 2), "At most two periods a day."),
  seen,
});

export const customerSearchInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter an email address.")),
});
export const anonymizeInput = customerSearchInput.extend({ seen });
