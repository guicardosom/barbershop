// What the manage page shows. Found by the manage token's hash, like the
// confirmation page, but cancelled bookings are included: the customer is told
// what happened. No email or phone is read. Never log the token.
import { and, desc, eq } from "drizzle-orm";
import { appointments, barbers, customers, emails, services } from "../db/schema";
import { changeRefusal } from "./change-booking";
import { manageTokenHash, TOKEN_SHAPE } from "./manage-token";
import { inApprovedTimeOff, listBarbersForService, type Db } from "./queries";
import { findReplacements, type Replacement } from "./replacement";

/** What the customer can do with the booking right now. The actions check again. */
export type ManageState =
  | "open"
  /** The service, or every barber who does it, is gone: cancel only. */
  | "cancel_only"
  /** Inside the cut-off: call the shop. */
  | "closed"
  | "past"
  | "cancelled";

export type ManagedBooking = {
  state: ManageState;
  serviceId: string;
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  barberId: string;
  barberName: string;
  /** ISO instants, so the whole object can be sent to the browser. */
  startsAt: string;
  endsAt: string;
  customerName: string | null;
  /** Who the booking can move to. */
  barbers: { id: string; name: string }[];
  /** The booked barber will be away, so there is no cut-off (D-96). */
  barberUnavailable: boolean;
  /** Then: who can take this same time, or null if nobody is free. */
  offer: Replacement | null;
};

export async function getManagedBooking(
  db: Db,
  token: string,
  now: Date,
): Promise<ManagedBooking | undefined> {
  if (!TOKEN_SHAPE.test(token)) return undefined;
  const [row] = await db
    .select({
      id: appointments.id,
      unavailable: inApprovedTimeOff,
      status: appointments.status,
      serviceId: appointments.serviceId,
      serviceName: services.name,
      serviceActive: services.active,
      priceCents: appointments.priceCents,
      barberId: appointments.barberId,
      barberName: barbers.name,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      customerName: customers.name,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(eq(appointments.manageTokenHash, manageTokenHash(token)));
  if (!row) return undefined;

  const { id, unavailable, status, serviceActive, startsAt, endsAt, ...shown } = row;
  const options = serviceActive ? await listBarbersForService(db, row.serviceId) : [];
  const barberUnavailable = unavailable && status === "booked" && startsAt > now;
  const refusal = changeRefusal({ status, startsAt, unavailable }, now);
  const state: ManageState =
    refusal === "cancelled"
      ? "cancelled"
      : startsAt <= now || status !== "booked"
        ? "past"
        : refusal
          ? "closed"
          : options.length === 0
            ? "cancel_only"
            : "open";

  let offer: Replacement | null = null;
  if (barberUnavailable && serviceActive) {
    const free = await findReplacements(
      db,
      { id, barberId: row.barberId, serviceId: row.serviceId, startsAt, endsAt },
      now,
    );
    // The one the email named, while they are still free.
    const [named] = await db
      .select({ barberId: emails.proposedBarberId })
      .from(emails)
      .where(and(eq(emails.appointmentId, id), eq(emails.kind, "barber_unavailable")))
      .orderBy(desc(emails.createdAt))
      .limit(1);
    offer = free.find((b) => b.id === named?.barberId) ?? free[0] ?? null;
  }

  return {
    ...shown,
    barberUnavailable,
    offer,
    state,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    durationMinutes: Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
    barbers: options,
  };
}
