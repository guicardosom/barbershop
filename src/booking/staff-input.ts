// What the staff forms send, checked again on the server. No server code here,
// so the forms can reuse it.
import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time, like 14:30.");

// Forms send "" for an empty optional field.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema.optional(),
  );

/** Whole days, or from a time on the first day to a time on the last. */
export const timeOffInput = z
  .object({
    /** Left out by a barber asking for their own. */
    barberId: z.uuid().optional(),
    fromDate: z.iso.date(),
    toDate: z.iso.date(),
    fromTime: optional(time),
    toTime: optional(time),
    note: optional(z.string().trim().max(100)),
    /** Owner only: the affected bookings the screen showed. */
    seen: z.array(z.uuid()).max(500).default([]),
  })
  .refine((v) => (v.fromTime === undefined) === (v.toTime === undefined), {
    path: ["toTime"],
    error: "Enter both times, or neither for whole days.",
  });

export const approveInput = z.object({
  timeOffId: z.uuid(),
  seen: z.array(z.uuid()).max(500),
});

export const timeOffId = z.object({ timeOffId: z.uuid() });

export const walkInInput = z.object({
  barberId: z.uuid(),
  serviceId: z.uuid(),
  /** Today, in the shop. */
  time,
  name: optional(z.string().trim().max(80)),
  /** One per form load, so a double tap adds one walk-in. */
  submissionId: z.uuid(),
  /** The barber was warned about working hours or time off, and saves anyway. */
  confirmed: z.boolean().default(false),
});

export const appointmentId = z.object({ appointmentId: z.uuid() });

export const markInput = z.object({
  appointmentId: z.uuid(),
  status: z.enum(["booked", "completed", "no_show"]),
});

export const reassignInput = z.object({
  appointmentId: z.uuid(),
  barberId: z.uuid(),
  // What the screen showed, so a booking changed since is not moved.
  currentStartsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  currentBarberId: z.uuid(),
});

export const dayInput = z.object({
  barberId: z.uuid().optional(),
  date: z.iso.date().optional(),
});
