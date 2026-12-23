// The app's wiring of deliver.ts to the real database, Resend and settings, for
// server actions (inside `after()`, so the customer does not wait).
import { getManageTokenSecret } from "../booking/manage-token";
import type { Db } from "../booking/queries";
import { emailConfig } from "./config";
import { deliverEmail, type DeliverDeps } from "./deliver";
import { resendSender } from "./resend";

/** Null when email is not set up: emails then wait in the queue. */
export function deliveryDeps(db: Db): DeliverDeps | null {
  const config = emailConfig();
  if (!config) return null;
  return {
    db,
    now: () => new Date(),
    send: resendSender(config),
    secret: getManageTokenSecret(),
    baseUrl: config.baseUrl,
  };
}

/** One try. A failure leaves the email queued for the daily job. */
export async function sendQueued(db: Db, emailId: string): Promise<void> {
  const deps = deliveryDeps(db);
  if (!deps) {
    console.error("sendQueued: email is not set up, so the email stays queued");
    return;
  }
  const result = await deliverEmail(emailId, deps);
  if (result === "failed" || result === "blocked" || result === "pending") {
    console.error(`sendQueued: the email was not sent (${result})`);
  }
}
