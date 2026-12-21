// Booking input, checked on the server even when the form checked it too.
// Step 4's form reuses this schema.
import { z } from "zod";

// Forms send "" for an empty optional field.
const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

export const bookingInput = z.object({
  serviceId: z.uuid(),
  /** A barber's id, or "any" to let the shop choose (F3). */
  barberId: z.union([z.uuid(), z.literal("any")]),
  /** Slot start as an ISO instant with an offset, e.g. 2027-01-05T15:00:00Z. */
  startsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  /** One per form load, so a double tap or a retry books only once. */
  submissionId: z.uuid(),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(254).pipe(z.email()),
  phone: optionalText(30).pipe(
    z
      .string()
      .regex(/^[0-9+()\-.\s]+$/, "Use digits, spaces and + ( ) - . only")
      .optional(),
  ),
});

export type BookingInput = z.output<typeof bookingInput>;
