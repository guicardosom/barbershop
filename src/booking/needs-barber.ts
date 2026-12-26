// Bookings that no longer fit their barber, and telling their customers
// (docs/decisions.md, D-99). Time off and every owner change use these, so a
// customer is offered another barber the same way whatever the cause.
import { and, asc, eq, gt, inArray, type SQL } from "drizzle-orm";
import { appointments, customers, emails, services } from "../db/schema";
import { queueEmail } from "../email/queue";
import type { Db, Tx } from "./queries";
import { findReplacements, type Replacement } from "./replacement";

/** A booking that needs a new barber if a change is saved. */
export type Affected = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  serviceName: string;
  customerName: string | null;
  phone: string | null;
  /** Who will be offered, or null if nobody is free at that time. */
  replacement: Replacement | null;
  /** The service is no longer offered, so the customer can only cancel (D-83). */
  cancelOnly: boolean;
};

/**
 * A barber's booked online appointments that have not started, soonest first.
 * With `lock`, their rows are held until the transaction ends.
 */
export async function upcomingBookings(
  db: Db | Tx,
  barberId: string,
  now: Date,
  { where, lock }: { where?: SQL; lock?: boolean } = {},
) {
  const query = db
    .select({
      id: appointments.id,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      serviceName: services.name,
      serviceActive: services.active,
      customerName: customers.name,
      phone: customers.phone,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .where(
      and(
        eq(appointments.barberId, barberId),
        eq(appointments.source, "online"),
        eq(appointments.status, "booked"),
        gt(appointments.startsAt, now),
        where,
      ),
    )
    .orderBy(asc(appointments.startsAt));
  return lock ? query.for("update", { of: appointments }) : query;
}

/** Adds who can take each booking, as things stand now. */
export async function withReplacements(
  db: Db | Tx,
  rows: Awaited<ReturnType<typeof upcomingBookings>>,
  now: Date,
): Promise<Affected[]> {
  const affected: Affected[] = [];
  // One after another: a transaction is one connection.
  for (const row of rows) {
    const cancelOnly = !row.serviceActive;
    const replacement = cancelOnly ? null : ((await findReplacements(db, row, now))[0] ?? null);
    const { id, startsAt, endsAt, serviceName, customerName, phone } = row;
    affected.push({ id, startsAt, endsAt, serviceName, customerName, phone, replacement, cancelOnly });
  }
  return affected;
}

/** Whether these are exactly the bookings the screen showed. */
export const sameBookings = (affected: { id: string }[], seen: string[]) =>
  affected.length === seen.length && affected.every((a) => seen.includes(a.id));

/** Inside the transaction that saves the change: emails replace the unsent reminders and offers. */
export async function notify(tx: Tx, barberId: string, affected: Affected[]): Promise<string[]> {
  if (affected.length === 0) return [];
  await tx
    .update(emails)
    .set({ status: "skipped" })
    .where(
      and(
        inArray(emails.appointmentId, affected.map((a) => a.id)),
        inArray(emails.kind, ["reminder", "barber_unavailable"]),
        eq(emails.status, "pending"),
      ),
    );
  const ids: string[] = [];
  for (const appointment of affected) {
    ids.push(
      await queueEmail(tx, {
        appointmentId: appointment.id,
        kind: "barber_unavailable",
        startsAt: appointment.startsAt,
        previousBarberId: barberId,
        proposedBarberId: appointment.replacement?.id,
      }),
    );
  }
  return ids;
}
