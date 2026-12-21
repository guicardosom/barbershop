// What the booking form's server action does, kept apart from "use server" so
// it can be tested: check the input, book, and turn the outcome into the
// answers the screens show. Nothing here logs, and no answer repeats what the
// customer typed.
import type { z } from "zod";
import { createBooking, type BookingDeps } from "./create-booking";
import { bookingInput } from "./input";

export type FieldErrors = Partial<Record<"name" | "email" | "phone", string>>;

export type SubmitResult =
  /**
   * `path` is the private confirmation page. It holds the manage token. With
   * "any barber" it adds `?barber=any`, only so the page can say the barber was
   * picked for the customer; the booking does not record that choice.
   *
   * `repeat` is set only when this submission had already booked (a retry after
   * a lost answer): it says what the first booking was. `matches` is false when
   * the customer changed the service, time, barber or their details since, so
   * the screen tells them instead of opening a booking they did not just ask for.
   */
  | {
      ok: true;
      path: string;
      repeat?: { startsAt: string; endsAt: string; barberId: string; matches: boolean };
    }
  /** The form fields to mark. Empty if the fault is not in a field (a bad service id, say). */
  | { ok: false; reason: "invalid_input"; fieldErrors: FieldErrors }
  /** Someone booked that time first. Back to the time list. */
  | { ok: false; reason: "slot_taken" }
  /** The time was never a slot, so the page was stale. Back to the time list. */
  | { ok: false; reason: "time_not_offered" }
  /** The service (back to step 1) or only the barber (back to step 2) is gone or no longer offered. */
  | { ok: false; reason: "unavailable"; what: "service" | "barber" }
  /** Turnstile refused the token (missing, expired or already used). Set by src/booking/guard.ts. */
  | { ok: false; reason: "bot_check_failed" }
  /** Too many attempts from one client. Set by src/booking/guard.ts. */
  | { ok: false; reason: "rate_limited"; retryAfterSeconds: number }
  /** Anything unexpected. The caller logs it. */
  | { ok: false; reason: "error" };

const FIELD_MESSAGES = {
  name: (issue: z.core.$ZodIssue) =>
    issue.code === "too_big" ? "Use 100 characters or fewer for your name" : "Enter your name",
  email: (issue: z.core.$ZodIssue) =>
    issue.code === "too_big"
      ? "That email address is too long"
      : "Enter an email like name@example.com",
  phone: (issue: z.core.$ZodIssue) =>
    issue.code === "too_big"
      ? "Use 30 characters or fewer for your phone number"
      : "Use digits, spaces and + ( ) - . only",
} as const;

/** One short message per field, from the first problem found. Never echoes the value. */
export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field !== "name" && field !== "email" && field !== "phone") continue;
    errors[field] ??= FIELD_MESSAGES[field](issue);
  }
  return errors;
}

export async function placeBooking(raw: unknown, deps: BookingDeps): Promise<SubmitResult> {
  const parsed = bookingInput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: "invalid_input", fieldErrors: fieldErrorsOf(parsed.error) };
  }

  const result = await createBooking(raw, deps);
  if (result.ok) {
    const picked = parsed.data.barberId === "any" ? "?barber=any" : "";
    const path = `/book/confirmed/${result.manageToken}${picked}`;
    if (!result.repeated) return { ok: true, path };
    return {
      ok: true,
      path,
      repeat: {
        startsAt: result.startsAt.toISOString(),
        endsAt: result.endsAt.toISOString(),
        barberId: result.barberId,
        matches: result.matchesRequest,
      },
    };
  }

  switch (result.reason) {
    case "slot_taken":
    case "time_not_offered":
      return { ok: false, reason: result.reason };
    case "unknown_service":
      return { ok: false, reason: "unavailable", what: "service" };
    case "unknown_barber":
      return { ok: false, reason: "unavailable", what: "barber" };
    case "invalid_input":
      return { ok: false, reason: "invalid_input", fieldErrors: {} };
  }
}
