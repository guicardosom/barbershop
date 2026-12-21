"use server";

import { getDb } from "@/db";
import { getManageTokenSecret } from "@/booking/manage-token";
import { placeBooking, type SubmitResult } from "@/booking/submit";
import { logError } from "@/lib/log-error";

// The booking form's action. The input is untrusted: placeBooking checks all of
// it again with Zod, whatever the form checked. Turnstile and the rate limit
// are added here in build step 4.3, before anything is booked.
export async function submitBooking(input: unknown): Promise<SubmitResult> {
  try {
    return await placeBooking(input, {
      db: getDb(),
      now: () => new Date(),
      secret: getManageTokenSecret(),
    });
  } catch (error) {
    logError("submitBooking", error);
    return { ok: false, reason: "error" };
  }
}
