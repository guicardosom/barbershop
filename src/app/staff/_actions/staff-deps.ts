// What the staff actions hand to the booking and owner functions.
import { after } from "next/server";
import type { StaffDeps } from "@/booking/time-off";
import { getDb } from "@/db";
import { sendQueued } from "@/email/send-queued";
import { logError } from "@/lib/log-error";

export function staffDeps(): StaffDeps {
  const db = getDb();
  return {
    db,
    now: () => new Date(),
    // After the answer, so nobody waits for Resend.
    onEmailQueued: (emailId) =>
      after(() => sendQueued(db, emailId).catch((error) => logError("sendQueued", error))),
  };
}
