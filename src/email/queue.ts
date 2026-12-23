// Putting emails in the queue (docs/decisions.md, D-79). Call these inside the
// transaction that makes the change being reported, so the change and the
// intent to email are saved together or not at all. Sending is deliver.ts.
import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { Db, Tx } from "../booking/queries";
import { shopDay } from "../booking/availability";
import { appointments, emails } from "../db/schema";

export type EmailKind = (typeof emails.$inferSelect)["kind"];

export async function queueEmail(
  tx: Db | Tx,
  email: {
    appointmentId: string;
    kind: EmailKind;
    startsAt: Date;
    /** For "rescheduled": where the booking moved from. */
    previousStartsAt?: Date;
    previousBarberId?: string;
  },
): Promise<string> {
  const [row] = await tx.insert(emails).values(email).returning({ id: emails.id });
  return row.id;
}

/** Drops the unsent emails of an appointment that has just moved or been cancelled. */
export async function skipPendingEmails(tx: Tx, appointmentId: string): Promise<void> {
  await tx
    .update(emails)
    .set({ status: "skipped" })
    .where(and(eq(emails.appointmentId, appointmentId), eq(emails.status, "pending")));
}

/**
 * Queues a reminder for every booked online appointment on the shop day after
 * `now`. Safe to run twice: one reminder per appointment and time. Returns how
 * many were added.
 */
export async function queueReminders(db: Db, now: Date): Promise<number> {
  const tomorrow = shopDay(shopDay(now).end);
  const added = await db
    .insert(emails)
    .select(
      db
        .select({
          id: sql`gen_random_uuid()`.as("id"),
          appointmentId: appointments.id,
          kind: sql`'reminder'::email_kind`.as("kind"),
          startsAt: appointments.startsAt,
          previousStartsAt: sql`NULL::timestamptz`.as("previous_starts_at"),
          previousBarberId: sql`NULL::uuid`.as("previous_barber_id"),
          status: sql`'pending'::email_status`.as("status"),
          attempts: sql`0`.as("attempts"),
          claimedUntil: sql`NULL::timestamptz`.as("claimed_until"),
          sentAt: sql`NULL::timestamptz`.as("sent_at"),
          lastError: sql`NULL::text`.as("last_error"),
          createdAt: sql`now()`.as("created_at"),
          updatedAt: sql`now()`.as("updated_at"),
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.status, "booked"),
            eq(appointments.source, "online"),
            gte(appointments.startsAt, tomorrow.start),
            lt(appointments.startsAt, tomorrow.end),
          ),
        ),
    )
    .onConflictDoNothing()
    .returning({ id: emails.id });
  return added.length;
}
