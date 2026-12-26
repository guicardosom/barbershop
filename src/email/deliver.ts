// Sends queued emails. A row is claimed first, so the send right after a booking
// and the daily job cannot both send it. The address and text are read from the
// appointment at send time. Nothing here logs.
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { shopDay } from "../booking/availability";
import { CHANGE_CUTOFF_HOURS } from "../booking/config";
import { manageToken } from "../booking/manage-token";
import { needsNewBarber, type Db } from "../booking/queries";
import { findReplacements } from "../booking/replacement";
import { appointments, barbers, customers, emails, services, timeOff, user } from "../db/schema";
import { renderEmail, renderTimeOffRequest } from "./render";
import type { Send, SendOutcome } from "./resend";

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
  /** Nothing can be sent for now (quota or API key). */
  | "blocked";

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

  const record = async (outcome: SendOutcome): Promise<Delivery> => {
    switch (outcome.kind) {
      case "sent":
        // A change made while it was being sent has skipped it: that stays, and
        // `sentAt` records that it went out all the same.
        await db
          .update(emails)
          .set({
            status: sql`CASE WHEN ${emails.status} = 'pending' THEN 'sent'::email_status ELSE ${emails.status} END`,
            claimedUntil: null,
            sentAt: deps.now(),
            lastError: null,
          })
          .where(eq(emails.id, id));
        return "sent";
      case "blocked":
        // Not this email's fault, so the attempt is not counted.
        await release({ attempts: claimed.attempts - 1, lastError: outcome.code });
        return "blocked";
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
  };
  const skip = async (): Promise<Delivery> => {
    await finish({ status: "skipped" });
    return "skipped";
  };
  // Every retry of one email has the same key.
  const key = `email/${id}`;

  // To an owner, about a request that may have been decided since.
  if (claimed.timeOffId) {
    const [request] = await db
      .select({
        status: timeOff.status,
        startsAt: timeOff.startsAt,
        endsAt: timeOff.endsAt,
        barberName: barbers.name,
      })
      .from(timeOff)
      .innerJoin(barbers, eq(barbers.id, timeOff.barberId))
      .where(eq(timeOff.id, claimed.timeOffId));
    const [owner] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, claimed.recipientUserId!));
    if (!request || !owner || request.status !== "pending" || request.endsAt <= now) return skip();
    const content = renderTimeOffRequest({ ...request, url: `${deps.baseUrl}/staff/time-off/${claimed.timeOffId}` });
    return record(await deps.send({ ...content, to: owner.email, idempotencyKey: key }));
  }

  const appointmentId = claimed.appointmentId!;
  const [row] = await db
    .select({
      unavailable: needsNewBarber,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      priceCents: appointments.priceCents,
      serviceName: services.name,
      serviceActive: services.active,
      barberName: barbers.name,
      email: customers.email,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .where(eq(appointments.id, appointmentId));

  const expected = claimed.kind === "cancelled" ? "cancelled" : "booked";
  if (
    !row ||
    row.status !== expected ||
    row.startsAt.getTime() !== claimed.startsAt.getTime() ||
    row.startsAt <= now ||
    // No reminder for a visit that still needs a new barber, and no "your
    // barber is away" once that is no longer true.
    (claimed.kind === "reminder" && row.unavailable) ||
    (claimed.kind === "barber_unavailable" &&
      (!row.unavailable || row.barberId !== claimed.previousBarberId))
  ) {
    return skip();
  }

  const url =
    claimed.kind === "cancelled"
      ? `${deps.baseUrl}/book`
      : `${deps.baseUrl}/book/manage/${manageToken(appointmentId, deps.secret)}`;
  // Only a "rescheduled" email says where the booking moved from.
  let previous: { startsAt: Date; barberName: string } | undefined;
  if (claimed.previousStartsAt && claimed.previousBarberId) {
    const [barber] = await db
      .select({ name: barbers.name })
      .from(barbers)
      .where(eq(barbers.id, claimed.previousBarberId));
    if (barber) previous = { startsAt: claimed.previousStartsAt, barberName: barber.name };
  }

  const sameDay = shopDay(now).start.getTime() === shopDay(row.startsAt).start.getTime();
  let proposedBarberId = claimed.proposedBarberId;
  // Before the first try, check the offer still stands. A retry must be the same
  // email under the same key, so it keeps what was offered.
  if (claimed.kind === "barber_unavailable" && claimed.attempts === 1) {
    // Nobody is named for a service the customer cannot move.
    const free = row.serviceActive ? await findReplacements(db, { ...row, id: appointmentId }, now) : [];
    if (!free.some((b) => b.id === proposedBarberId)) {
      proposedBarberId = free[0]?.id ?? null;
      await db.update(emails).set({ proposedBarberId }).where(eq(emails.id, id));
    }
  }
  let proposedName: string | undefined;
  if (proposedBarberId) {
    const [barber] = await db
      .select({ name: barbers.name })
      .from(barbers)
      .where(eq(barbers.id, proposedBarberId));
    proposedName = barber?.name;
  }

  const content = renderEmail({
    ...row,
    // Only a row about a time off request has that kind, and it left above.
    kind: claimed.kind as Exclude<typeof claimed.kind, "time_off_request">,
    url,
    previous,
    proposedName,
    cancelOnly: !row.serviceActive,
    // From when it was queued, not now: a retry under the same idempotency key
    // must be the same email.
    changesClosed:
      row.startsAt.getTime() - claimed.createdAt.getTime() < CHANGE_CUTOFF_HOURS * 3_600_000,
    sameDay,
  });
  // A reminder retried on the day says "today", so it is a different email and
  // needs its own key.
  const idempotencyKey = sameDay && claimed.kind === "reminder" ? `${key}/today` : key;
  return record(await deps.send({ ...content, to: row.email, idempotencyKey }));
}

export type DeliverySummary = Record<Delivery, number>;

/** Sends every queued email, oldest first, one at a time. Stops when blocked. */
export async function deliverPending(deps: DeliverDeps): Promise<DeliverySummary> {
  const summary: DeliverySummary = {
    sent: 0,
    pending: 0,
    failed: 0,
    skipped: 0,
    not_claimed: 0,
    blocked: 0,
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
    if (result === "blocked") break;
  }
  return summary;
}
