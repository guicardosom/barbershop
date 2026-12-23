"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { getDb } from "@/db";
import { cancelBooking, rescheduleBooking, type ChangeDeps } from "@/booking/change-booking";
import { getManagedBooking, type ManagedBooking } from "@/booking/managed-booking";
import { sendQueued } from "@/email/send-queued";
import { clientAddress, clientKeyHash, getRateLimitSecret } from "@/lib/client-address";
import { logError } from "@/lib/log-error";
import { hitRateLimit } from "@/lib/rate-limit";

// The input is untrusted: cancelBooking and rescheduleBooking check all of it
// with Zod, including the token. Both are limited to 10 attempts per 10 minutes
// per client. No bot check: it would load a third-party script on a page whose
// link is the customer's key (docs/decisions.md, D-84).

type Refused =
  | { ok: false; reason: "rate_limited"; retryAfterSeconds: number }
  | { ok: false; reason: "changed" | "too_late" | "slot_taken" | "time_not_offered" | "error" };

export type CancelOutcome = { ok: true } | Refused;
export type RescheduleOutcome = { ok: true; booking: ManagedBooking } | Refused;

async function limit(): Promise<Refused | null> {
  const keyHash = clientKeyHash(getRateLimitSecret(), "manage", clientAddress(await headers()));
  const result = await hitRateLimit({ db: getDb(), now: new Date(), scope: "manage", keyHash });
  return result.allowed
    ? null
    : { ok: false, reason: "rate_limited", retryAfterSeconds: result.retryAfterSeconds };
}

function changeDeps(): ChangeDeps {
  const db = getDb();
  return {
    db,
    now: () => new Date(),
    // After the answer, so the customer does not wait for Resend.
    onEmailQueued: (emailId) =>
      after(() => sendQueued(db, emailId).catch((error) => logError("sendQueued", error))),
  };
}

/** Anything else means the page is out of date, and reloading it shows why. */
const refused = (reason: string): Refused => ({
  ok: false,
  reason:
    reason === "too_late" || reason === "slot_taken" || reason === "time_not_offered"
      ? reason
      : reason === "invalid_input"
        ? "error"
        : "changed",
});

export async function cancelAction(input: unknown): Promise<CancelOutcome> {
  try {
    const limited = await limit();
    if (limited) return limited;
    const result = await cancelBooking(input, changeDeps());
    return result.ok ? { ok: true } : refused(result.reason);
  } catch (error) {
    logError("cancelAction", error);
    return { ok: false, reason: "error" };
  }
}

export async function rescheduleAction(input: unknown): Promise<RescheduleOutcome> {
  try {
    const limited = await limit();
    if (limited) return limited;
    const deps = changeDeps();
    const result = await rescheduleBooking(input, deps);
    if (!result.ok) return refused(result.reason);
    // The token passed the check above, so it is a string.
    const { token } = input as { token: string };
    const booking = await getManagedBooking(deps.db, token, deps.now());
    return booking ? { ok: true, booking } : { ok: false, reason: "changed" };
  } catch (error) {
    logError("rescheduleAction", error);
    return { ok: false, reason: "error" };
  }
}
