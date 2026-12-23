import { connection } from "next/server";
import { getDb } from "@/db";
import { isScheduler } from "@/email/cron-auth";
import { deliverPending } from "@/email/deliver";
import { queueReminders } from "@/email/queue";
import { deliveryDeps } from "@/email/send-queued";
import { logError } from "@/lib/log-error";

// The daily job (vercel.json): queue reminders for tomorrow, then send every
// email still waiting, which also retries the ones that failed. Safe to run
// twice. The answer holds only counts.
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  await connection();
  if (!isScheduler(request.headers.get("authorization"))) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const db = getDb();
    const reminders = await queueReminders(db, new Date());
    const deps = deliveryDeps(db);
    if (!deps) {
      console.error("GET /api/cron/emails: email is not set up, so nothing was sent");
      return Response.json({ error: "not_configured", reminders }, { status: 500, headers: NO_STORE });
    }
    const emails = await deliverPending(deps);
    if (emails.failed || emails.blocked || emails.pending) {
      console.error(
        `GET /api/cron/emails: ${emails.failed} failed, ${emails.pending} to retry, sending ${emails.blocked ? "blocked (quota or API key)" : "ok"}`,
      );
    }
    return Response.json({ reminders, emails }, { headers: NO_STORE });
  } catch (error) {
    logError("GET /api/cron/emails", error);
    return Response.json({ error: "error" }, { status: 500, headers: NO_STORE });
  }
}
