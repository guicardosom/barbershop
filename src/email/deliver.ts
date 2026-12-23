// Sends queued emails. A row is claimed first, so the send right after a booking
// and the daily job cannot both send it. The address and text are read from the
// appointment at send time. Nothing here logs.
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { shopDay } from "../booking/availability";
import { CHANGE_CUTOFF_HOURS } from "../booking/config";
import { manageToken } from "../booking/manage-token";
import type { Db } from "../booking/queries";
import { appointments, barbers, customers, emails, services } from "../db/schema";
import { renderEmail } from "./render";
import type { Send } from "./resend";

/** With the daily job, about five days of trying. */
export const MAX_ATTEMPTS = 5;
const CLAIM_MS = 5 * 60_000;
const BATCH = 200;

export type DeliverDeps = {
  db: Db;
  now: () => Date;
  send: Send;
  /** The manage token secret, to rebuild the private link. */
  secret: Buffer;
  baseUrl: string;
};

export type Delivery =
  | "sent"
  /** Still queued, to be tried again. */
  | "pending"
  | "failed"
  /** No longer true (moved, cancelled or started), so never sent. */
  | "skipped"
  /** Someone else holds it, or it is already dealt with. */
  | "not_claimed"
  | "quota";

export async function deliverEmail(id: string, deps: DeliverDeps): Promise<Delivery> {
  const { db } = deps;
  const now = deps.now();

  const [claimed] = await db
    .update(emails)
    .set({
      claimedUntil: new Date(now.getTime() + CLAIM_MS),
      attempts: sql`${emails.attempts} + 1`,
    })
    .where(
      and(
        eq(emails.id, id),
        eq(emails.status, "pending"),
        or(isNull(emails.claimedUntil), lt(emails.claimedUntil, now)),
      ),
    )
    .returning();
  if (!claimed) return "not_claimed";

  const finish = async (values: Partial<typeof emails.$inferInsert>) => {
    await db
      .update(emails)
      .set({ claimedUntil: null, ...values })
      .where(eq(emails.id, id));
  };
  // Back to the queue, unless a change skipped it while it was being sent.
  const release = async (values: Partial<typeof emails.$inferInsert>) => {
    await db
      .update(emails)
      .set({ claimedUntil: null, ...values })
      .where(and(eq(emails.id, id), eq(emails.status, "pending")));
  };

  const [row] = await db
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      priceCents: appointments.priceCents,
      serviceName: services.name,
      barberName: barbers.name,
      email: customers.email,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .where(eq(appointments.id, claimed.appointmentId));

  const expected = claimed.kind === "cancelled" ? "cancelled" : "booked";
  if (
    !row ||
    row.status !== expected ||
    row.startsAt.getTime() !== claimed.startsAt.getTime() ||
    row.startsAt <= now
  ) {
    await finish({ status: "skipped" });
    return "skipped";
  }

  const url =
    claimed.kind === "cancelled"
      ? `${deps.baseUrl}/book`
      : `${deps.baseUrl}/book/manage/${manageToken(claimed.appointmentId, deps.secret)}`;
  // Only a "rescheduled" email says where the booking moved from.
  let previous: { startsAt: Date; barberName: string } | undefined;
  if (claimed.previousStartsAt && claimed.previousBarberId) {
    const [barber] = await db
      .select({ name: barbers.name })
      .from(barbers)
      .where(eq(barbers.id, claimed.previousBarberId));
    if (barber) previous = { startsAt: claimed.previousStartsAt, barberName: barber.name };
  }

  const content = renderEmail({
    ...row,
    kind: claimed.kind,
    url,
    previous,
    changesClosed: row.startsAt.getTime() - now.getTime() < CHANGE_CUTOFF_HOURS * 3_600_000,
    // A reminder that is retried can go out on the day itself.
    sameDay: shopDay(now).start.getTime() === shopDay(row.startsAt).start.getTime(),
  });
  const outcome = await deps.send({ ...content, to: row.email, idempotencyKey: `email/${id}` });

  switch (outcome.kind) {
    case "sent":
      await finish({ status: "sent", sentAt: deps.now(), lastError: null });
      return "sent";
    case "quota":
      // Not this email's fault, so the attempt is not counted.
      await release({ attempts: claimed.attempts - 1, lastError: outcome.code });
      return "quota";
    case "retry":
      if (claimed.attempts < MAX_ATTEMPTS) {
        await release({ lastError: outcome.code });
        return "pending";
      }
      await release({ status: "failed", lastError: outcome.code });
      return "failed";
    case "failed":
      await release({ status: "failed", lastError: outcome.code });
      return "failed";
  }
}

export type DeliverySummary = Record<Delivery, number>;

/** Sends every queued email, oldest first, one at a time. Stops at the quota. */
export async function deliverPending(deps: DeliverDeps): Promise<DeliverySummary> {
  const summary: DeliverySummary = {
    sent: 0,
    pending: 0,
    failed: 0,
    skipped: 0,
    not_claimed: 0,
    quota: 0,
  };
  const queued = await deps.db
    .select({ id: emails.id })
    .from(emails)
    .where(eq(emails.status, "pending"))
    .orderBy(asc(emails.createdAt), asc(emails.id))
    .limit(BATCH);
  for (const { id } of queued) {
    const result = await deliverEmail(id, deps);
    summary[result]++;
    if (result === "quota") break;
  }
  return summary;
}
