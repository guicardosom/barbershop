"use server";

import { headers } from "next/headers";
import { getDb } from "@/db";
import { guardBooking } from "@/booking/guard";
import { getManageTokenSecret } from "@/booking/manage-token";
import { placeBooking, type SubmitResult } from "@/booking/submit";
import { logError } from "@/lib/log-error";

// The booking form's action. The input is untrusted: placeBooking checks all of
// it again with Zod, whatever the form checked. Before anything is booked, the
// rate limit (5 attempts per 10 minutes per client) and the Turnstile check
// run (src/booking/guard.ts).
export async function submitBooking(input: unknown): Promise<SubmitResult> {
  try {
    const db = getDb();
    const guard = await guardBooking(input, { db, now: new Date(), headers: await headers() });
    if (!guard.ok) {
      return guard.reason === "rate_limited"
        ? { ok: false, reason: "rate_limited", retryAfterSeconds: guard.retryAfterSeconds }
        : { ok: false, reason: guard.reason };
    }

    return await placeBooking(input, {
      db,
      now: () => new Date(),
      secret: getManageTokenSecret(),
    });
  } catch (error) {
    logError("submitBooking", error);
    return { ok: false, reason: "error" };
  }
}
