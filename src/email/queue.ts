// Putting emails in the queue (docs/decisions.md, D-79). Call these inside the
// transaction that makes the change being reported, so the change and the
// intent to email are saved together or not at all. Sending is deliver.ts.
import { and, eq, gte, lt, ne, not, or, sql } from "drizzle-orm";
import { inApprovedTimeOff, type Db, type Tx } from "../booking/queries";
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
    /** For "barber_unavailable": who is offered instead. */
    proposedBarberId?: string;
  },
): Promise<string> {
  const [row] = await tx.insert(emails).values(email).returning({ id: emails.id });
  return row.id;
}

/** Tells one owner about a barber's time off request. */
export async function queueTimeOffRequest(
  tx: Tx,
  request: { timeOffId: string; recipientUserId: string; startsAt: Date },
): Promise<string> {
  const [row] = await tx
    .insert(emails)
    .values({ ...request, kind: "time_off_request" })
    .returning({ id: emails.id });
  return row.id;
}

/**
 * Drops the unsent emails of an appointment that has just moved or been
 * cancelled. A reminder for `keepReminderAt`, the time it still has, stays.
 */
export async function skipPendingEmails(
  tx: Tx,
  appointmentId: string,
  keepReminderAt?: Date,
): Promise<void> {
  await tx
    .update(emails)
    .set({ status: "skipped" })
    .where(
      and(
        eq(emails.appointmentId, appointmentId),
        eq(emails.status, "pending"),
        keepReminderAt
          ? or(ne(emails.kind, "reminder"), ne(emails.startsAt, keepReminderAt))
          : undefined,
      ),
    );
}

/**
 * Queues a reminder for every booked online appointment on the shop day after
 * `now`, except those whose barber will be away. Safe to run twice: one reminder per appointment and time. One that was
 * skipped unsent, because the booking moved away and back, is queued again.
 * Returns how many were queued.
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
          timeOffId: sql`NULL::uuid`.as("time_off_id"),
          recipientUserId: sql`NULL::text`.as("recipient_user_id"),
          kind: sql`'reminder'::email_kind`.as("kind"),
          startsAt: appointments.startsAt,
          previousStartsAt: sql`NULL::timestamptz`.as("previous_starts_at"),
          previousBarberId: sql`NULL::uuid`.as("previous_barber_id"),
          proposedBarberId: sql`NULL::uuid`.as("proposed_barber_id"),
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
            not(inApprovedTimeOff),
            gte(appointments.startsAt, tomorrow.start),
            lt(appointments.startsAt, tomorrow.end),
          ),
        ),
    )
    .onConflictDoUpdate({
      target: [emails.appointmentId, emails.startsAt],
      targetWhere: sql`${emails.kind} = 'reminder'`,
      set: { status: "pending", attempts: 0, claimedUntil: null, lastError: null },
      setWhere: sql`${emails.status} = 'skipped' AND ${emails.sentAt} IS NULL`,
    })
    .returning({ id: emails.id });
  return added.length;
}
