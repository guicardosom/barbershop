// The booking shown on the private confirmation page. Found by the manage
// token's hash, so the token in the link is the only way in. Reads only what the
// page shows: no email, no phone. Never log the token.
import { and, eq, ne } from "drizzle-orm";
import { appointments, barbers, customers, services } from "../db/schema";
import { manageTokenHash } from "./manage-token";
import type { Db } from "./queries";

// HMAC-SHA256 as base64url is always 43 characters. Anything else cannot be a
// token, so it is refused before the database is asked.
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export type Confirmation = {
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  /** The barber who was assigned, also after "any barber". */
  barberName: string;
  startsAt: Date;
  endsAt: Date;
  customerName: string | null;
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
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(
      and(eq(appointments.manageTokenHash, manageTokenHash(token)), ne(appointments.status, "cancelled")),
    );
  if (!row) return undefined;
  return {
    ...row,
    durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
  };
}
