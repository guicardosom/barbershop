// What the manage page shows. Found by the manage token's hash, like the
// confirmation page, but cancelled bookings are included: the customer is told
// what happened. No email or phone is read. Never log the token.
import { eq } from "drizzle-orm";
import { appointments, barbers, customers, services } from "../db/schema";
import { changeRefusal } from "./change-booking";
import { manageTokenHash, TOKEN_SHAPE } from "./manage-token";
import { listBarbersForService, type Db } from "./queries";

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
};

export async function getManagedBooking(
  db: Db,
  token: string,
  now: Date,
): Promise<ManagedBooking | undefined> {
  if (!TOKEN_SHAPE.test(token)) return undefined;
  const [row] = await db
    .select({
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

  const { status, serviceActive, startsAt, endsAt, ...shown } = row;
  const options = serviceActive ? await listBarbersForService(db, row.serviceId) : [];
  const refusal = changeRefusal({ status, startsAt }, now);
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

  return {
    ...shown,
    state,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    durationMinutes: Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
    barbers: options,
  };
}
