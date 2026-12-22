// Database reads for booking. Each works on the app's pool or inside a
// transaction. Only the columns booking needs are read.
import { and, asc, count, eq, gt, gte, lt, ne, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "../db/schema";
import {
  appointments,
  barberServices,
  barbers,
  customers,
  services,
  timeOff,
  workingHours,
} from "../db/schema";
import type { BarberLoad } from "./assign";
import type { Busy, WorkingWindow } from "./availability";
import { submissionHash } from "./manage-token";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Executor = Db | Tx;

type DayBounds = { start: Date; end: Date };

export async function getActiveService(db: Executor, serviceId: string) {
  const [service] = await db
    .select({
      id: services.id,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
    })
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.active, true)));
  return service;
}

/**
 * Active services for the booking screen (F1), in the owner's order
 * (sort_order, lowest first), then by name so the order is always stable.
 */
export async function listActiveServices(db: Executor) {
  return db
    .select({
      id: services.id,
      name: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
    })
    .from(services)
    .where(eq(services.active, true))
    .orderBy(asc(services.sortOrder), asc(services.name));
}

const offersService = (serviceId: string) => sql`EXISTS (
  SELECT 1 FROM ${barberServices}
  WHERE ${barberServices.barberId} = ${barbers.id}
    AND ${barberServices.serviceId} = ${serviceId}
)`;

/** Leaves out the appointment being moved, so it does not block itself. */
const notThe = (appointmentId: string | undefined) =>
  appointmentId ? ne(appointments.id, appointmentId) : undefined;

/** Active barbers who offer the service, with their load that shop day. */
export async function barberLoads(
  db: Executor,
  serviceId: string,
  day: DayBounds,
  ignoreAppointmentId?: string,
): Promise<BarberLoad[]> {
  const rows = await db
    .select({ id: barbers.id, name: barbers.name, appointmentsThatDay: count(appointments.id) })
    .from(barbers)
    .leftJoin(
      appointments,
      and(
        eq(appointments.barberId, barbers.id),
        ne(appointments.status, "cancelled"),
        gte(appointments.startsAt, day.start),
        lt(appointments.startsAt, day.end),
        notThe(ignoreAppointmentId),
      ),
    )
    .where(and(eq(barbers.active, true), offersService(serviceId)))
    .groupBy(barbers.id, barbers.name)
    .orderBy(asc(barbers.name));
  return rows;
}

/** Active barbers who offer the service, by name, for the barber choice. */
export async function listBarbersForService(db: Executor, serviceId: string) {
  return db
    .select({ id: barbers.id, name: barbers.name })
    .from(barbers)
    .where(and(eq(barbers.active, true), offersService(serviceId)))
    .orderBy(asc(barbers.name));
}

/** Which active barbers offer which active service, for the barber step. By barber name. */
export async function listServiceBarbers(db: Executor) {
  return db
    .select({ serviceId: barberServices.serviceId, barberId: barbers.id, name: barbers.name })
    .from(barberServices)
    .innerJoin(barbers, eq(barbers.id, barberServices.barberId))
    .innerJoin(services, eq(services.id, barberServices.serviceId))
    .where(and(eq(barbers.active, true), eq(services.active, true)))
    .orderBy(asc(barbers.name));
}

export async function barberOffersService(db: Executor, barberId: string, serviceId: string) {
  const rows = await db
    .select({ id: barbers.id })
    .from(barbers)
    .where(and(eq(barbers.id, barberId), eq(barbers.active, true), offersService(serviceId)));
  return rows.length === 1;
}

/**
 * Locks the barber's row until the transaction ends (docs/decisions.md,
 * D-32). Every transaction that adds or moves an appointment, or adds time
 * off, must call this before it checks anything. Needs the app's UPDATE grant
 * on barbers. Returns false if the barber is inactive or does not offer the
 * service (any more).
 */
export async function lockBarber(tx: Tx, barberId: string, serviceId: string) {
  const rows = await tx
    .select({ id: barbers.id, active: barbers.active, offers: offersService(serviceId) })
    .from(barbers)
    .where(eq(barbers.id, barberId))
    .for("update");
  const row = rows[0];
  return Boolean(row?.active && row.offers);
}

/** Working hours, time off and live appointments that touch the shop day. */
export async function barberDay(
  tx: Executor,
  barberId: string,
  day: DayBounds,
  ignoreAppointmentId?: string,
): Promise<{ hours: WorkingWindow[]; timeOff: Busy[]; appointments: Busy[] }> {
  // One after another: a transaction is one connection, and node-postgres
  // does not allow overlapping queries on it.
  const hours = await tx
    .select({ weekday: workingHours.weekday, start: workingHours.startTime, end: workingHours.endTime })
    .from(workingHours)
    .where(eq(workingHours.barberId, barberId));
  const off = await tx
    .select({ startsAt: timeOff.startsAt, endsAt: timeOff.endsAt })
    .from(timeOff)
    .where(
      and(eq(timeOff.barberId, barberId), lt(timeOff.startsAt, day.end), gt(timeOff.endsAt, day.start)),
    );
  const booked = await tx
    .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
    .from(appointments)
    .where(
      and(
        eq(appointments.barberId, barberId),
        ne(appointments.status, "cancelled"),
        lt(appointments.startsAt, day.end),
        gt(appointments.endsAt, day.start),
        notThe(ignoreAppointmentId),
      ),
    );
  return { hours, timeOff: off, appointments: booked };
}

export async function findBySubmission(db: Executor, submissionId: string) {
  const [row] = await db
    .select({
      id: appointments.id,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      customerName: customers.name,
      customerEmail: customers.email,
      customerPhone: customers.phone,
    })
    .from(appointments)
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(eq(appointments.submissionHash, submissionHash(submissionId)));
  return row;
}

/**
 * The booking a manage link points to, found by the token's hash. With `lock`,
 * the appointment row is held until the transaction ends.
 */
export async function findByManageTokenHash(db: Executor, tokenHash: string, lock = false) {
  const query = db
    .select({
      id: appointments.id,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
    })
    .from(appointments)
    .where(eq(appointments.manageTokenHash, tokenHash));
  const [row] = await (lock ? query.for("update") : query);
  return row;
}
