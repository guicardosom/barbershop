// The booking shown on the private confirmation page. Found by the manage
// token's hash, so the token in the link is the only way in. Reads only what the
// page shows: no email, no phone. Never log the token.
import { and, eq, ne } from "drizzle-orm";
import { appointments, barbers, customers, services } from "../db/schema";
import { DELETED_NAME } from "./retention";
import { manageTokenHash, TOKEN_SHAPE } from "./manage-token";
import { needsNewBarber, type Db } from "./queries";

export type Confirmation = {
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  /** The barber who was assigned, also after "any barber". */
  barberName: string;
  startsAt: Date;
  endsAt: Date;
  customerName: string | null;
  /** The barber will be away, so it can be changed until it starts (D-96). */
  barberUnavailable: boolean;
};

/** Undefined for an unknown token and for a cancelled booking: the page cannot tell them apart. */
export async function getConfirmation(db: Db, token: string): Promise<Confirmation | undefined> {
  if (!TOKEN_SHAPE.test(token)) return undefined;
  const [row] = await db
    .select({
      serviceName: services.name,
      priceCents: appointments.priceCents,
      barberName: barbers.name,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      customerName: customers.name,
      status: appointments.status,
      unavailable: needsNewBarber,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(
      and(eq(appointments.manageTokenHash, manageTokenHash(token)), ne(appointments.status, "cancelled")),
    );
  if (!row) return undefined;
  const { status, unavailable, ...shown } = row;
  return {
    ...shown,
    // Not "Booked for Deleted customer" on an old link.
    customerName: shown.customerName === DELETED_NAME ? null : shown.customerName,
    barberUnavailable: unavailable && status === "booked",
    durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
  };
}
