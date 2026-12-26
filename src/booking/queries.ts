// Database reads for booking. Each works on the app's pool or inside a
// transaction. Only the columns booking needs are read.
import { and, asc, count, eq, gt, gte, lt, ne, notInArray, sql, type SQL } from "drizzle-orm";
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
import { SHOP_ZONE } from "./config";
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

/** Appointments in these states take no time: their slot is free again. */
export const holdsTime = notInArray(appointments.status, ["cancelled", "no_show"]);

// Written out as text, with every column qualified, on purpose: in a query with
// no join, Drizzle drops the table name from columns inside a selected
// expression, and "barber_id" = "barber_id" is true for every row.
const zone = sql.raw(`'${SHOP_ZONE}'`);
const localStart = sql`("appointments"."starts_at" AT TIME ZONE ${zone})`;
// Start plus length: converting the end by itself can put it before the start on
// the night the clocks go back, which tsrange refuses.
const localEnd = sql`(${localStart} + ("appointments"."ends_at" - "appointments"."starts_at"))`;

/**
 * Whether the appointment no longer fits its barber: approved time off overlaps
 * it, the barber is inactive or has stopped doing the service, or it falls
 * outside their working hours. For a booked online appointment that has not
 * started, this means it needs a new barber (docs/decisions.md, D-99). Worked
 * out, never stored. Only for queries that read "appointments" under that name.
 *
 * range_agg joins rows that touch, as availability.ts does (D-28).
 */
export const needsNewBarber = sql<boolean>`(
  EXISTS (
    SELECT 1 FROM "time_off" AS off
    WHERE off."barber_id" = "appointments"."barber_id"
      AND off."status" = 'approved'
      AND off."starts_at" < "appointments"."ends_at"
      AND off."ends_at" > "appointments"."starts_at"
  )
  OR NOT EXISTS (
    SELECT 1 FROM "barbers" AS b
    JOIN "barber_services" AS does ON does."barber_id" = b."id"
    WHERE b."id" = "appointments"."barber_id"
      AND b."active"
      AND does."service_id" = "appointments"."service_id"
  )
  OR NOT COALESCE(
    tsrange(${localStart}, ${localEnd}) <@ (
      SELECT range_agg(tsrange(${localStart}::date + hours."start_time", ${localStart}::date + hours."end_time"))
      FROM "working_hours" AS hours
      WHERE hours."barber_id" = "appointments"."barber_id"
        AND hours."weekday" = EXTRACT(ISODOW FROM ${localStart})
    ),
    false
  )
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
  const row = await lockBarberRow(tx, barberId);
  if (!row?.active) return false;
  // A second statement: one that waited for the lock would still read the
  // services as they were when it started.
  const [offer] = await tx
    .select({ offers: offersService(serviceId) })
    .from(barbers)
    .where(eq(barbers.id, barberId));
  return Boolean(offer?.offers);
}

/**
 * Locks the barber's row for a transaction that is not about one service:
 * time off and changes to a visit (D-32).
 */
export async function lockBarberRow(tx: Tx, barberId: string) {
  const [row] = await tx
    .select({ id: barbers.id, name: barbers.name, active: barbers.active })
    .from(barbers)
    .where(eq(barbers.id, barberId))
    .for("update");
  return row;
}

/** One appointment by id, for staff. With `lock`, held until the transaction ends. */
export async function findAppointment(db: Executor, id: string, lock = false) {
  if (lock) await lockAppointments(db, eq(appointments.id, id));
  const query = db
    .select({
      id: appointments.id,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      source: appointments.source,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      unavailable: needsNewBarber,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  const [row] = await query;
  return row;
}

/** Working hours, approved time off and appointments that touch the shop day. */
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
      and(
        eq(timeOff.barberId, barberId),
        eq(timeOff.status, "approved"),
        lt(timeOff.startsAt, day.end),
        gt(timeOff.endsAt, day.start),
      ),
    );
  const booked = await tx
    .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
    .from(appointments)
    .where(
      and(
        eq(appointments.barberId, barberId),
        holdsTime,
        lt(appointments.startsAt, day.end),
        gt(appointments.endsAt, day.start),
        notThe(ignoreAppointmentId),
      ),
    );
  return { hours, timeOff: off, appointments: booked };
}

/**
 * Locks in a statement of its own. A statement that waits for a row lock still
 * sees other tables as they were before the wait, so `unavailable`, read in the
 * same one, could miss time off approved by whoever held the lock.
 */
async function lockAppointments(db: Executor, where: SQL) {
  await db.select({ id: appointments.id }).from(appointments).where(where).for("update");
}

export async function findBySubmission(db: Executor, submissionId: string) {
  const [row] = await db
    .select({
      id: appointments.id,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      walkInName: appointments.walkInName,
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
  if (lock) await lockAppointments(db, eq(appointments.manageTokenHash, tokenHash));
  const query = db
    .select({
      id: appointments.id,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      /** It needs a new barber (see needsNewBarber). */
      unavailable: needsNewBarber,
    })
    .from(appointments)
    .where(eq(appointments.manageTokenHash, tokenHash));
  const [row] = await query;
  return row;
}

/** The active services one barber does, in the order customers see them. */
export async function listServicesOfBarber(db: Executor, barberId: string) {
  return db
    .select({
      id: services.id,
      name: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
    })
    .from(barberServices)
    .innerJoin(services, eq(services.id, barberServices.serviceId))
    .where(and(eq(barberServices.barberId, barberId), eq(services.active, true)))
    .orderBy(asc(services.sortOrder), asc(services.name));
}
