// One barber's day, for the staff day view (F8, F9). A barber gets their own
// only. A customer's email address is shown only to the owner, and only when a
// booking needs a new barber and has no phone number (docs/decisions.md, D-98).
import { and, asc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { scheduleBarberId, type Staff } from "../auth/staff";
import { appointments, barbers, customers, services, timeOff, workingHours } from "../db/schema";
import { shopDay } from "./availability";
import { SHOP_ZONE } from "./config";
import { inApprovedTimeOff } from "./queries";
import { findReplacements, type Replacement } from "./replacement";
import { dayInput } from "./staff-input";
import type { StaffActor, StaffDeps } from "./time-off";
import { DateTime } from "luxon";

export type DayAppointment = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: "booked" | "completed" | "no_show";
  walkIn: boolean;
  serviceName: string;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  needsNewBarber: boolean;
  /** For the owner's move: who is free at that time. */
  replacements: Replacement[];
};

export type Day = {
  barberId: string;
  barberName: string;
  date: string;
  today: string;
  hours: { start: string; end: string }[];
  timeOff: { id: string; startsAt: Date; endsAt: Date; status: "pending" | "approved"; note: string | null }[];
  appointments: DayAppointment[];
};

/** Null when this person may not see that schedule, or there is no such barber. */
export async function getDay(raw: unknown, staff: StaffActor, deps: StaffDeps): Promise<Day | null> {
  const parsed = dayInput.safeParse(raw);
  if (!parsed.success) return null;
  const { db } = deps;
  const owner = staff.role === "owner";

  let barberId = scheduleBarberId(staff as Staff, parsed.data.barberId);
  // An owner who is not a barber starts on the first one by name.
  if (!barberId && owner) {
    [barberId = null] = (
      await db.select({ id: barbers.id }).from(barbers).orderBy(asc(barbers.name)).limit(1)
    ).map((b) => b.id);
  }
  if (!barberId) return null;
  const [barber] = await db.select({ name: barbers.name }).from(barbers).where(eq(barbers.id, barberId));
  if (!barber) return null;

  const now = deps.now();
  const today = shopDay(now).date;
  const date = parsed.data.date ?? today;
  const midnight = DateTime.fromISO(date, { zone: SHOP_ZONE });
  const day = shopDay(midnight.toJSDate());

  const hours = await db
    .select({ start: workingHours.startTime, end: workingHours.endTime })
    .from(workingHours)
    .where(and(eq(workingHours.barberId, barberId), eq(workingHours.weekday, midnight.weekday)))
    .orderBy(asc(workingHours.startTime));
  const off = await db
    .select({
      id: timeOff.id,
      startsAt: timeOff.startsAt,
      endsAt: timeOff.endsAt,
      status: timeOff.status,
      note: timeOff.reason,
    })
    .from(timeOff)
    .where(
      and(
        eq(timeOff.barberId, barberId),
        inArray(timeOff.status, ["pending", "approved"]),
        lt(timeOff.startsAt, day.end),
        gt(timeOff.endsAt, day.start),
      ),
    )
    .orderBy(asc(timeOff.startsAt));
  const rows = await db
    .select({
      id: appointments.id,
      serviceId: appointments.serviceId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      source: appointments.source,
      serviceName: services.name,
      walkInName: appointments.walkInName,
      customerName: customers.name,
      phone: customers.phone,
      email: customers.email,
      unavailable: inApprovedTimeOff,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(
      and(
        eq(appointments.barberId, barberId),
        ne(appointments.status, "cancelled"),
        gt(appointments.endsAt, day.start),
        lt(appointments.startsAt, day.end),
      ),
    )
    .orderBy(asc(appointments.startsAt));

  const list: DayAppointment[] = [];
  for (const row of rows) {
    const walkIn = row.source === "walk_in";
    const status = row.status as DayAppointment["status"];
    const needsNewBarber = !walkIn && status === "booked" && row.startsAt > now && row.unavailable;
    list.push({
      id: row.id,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      status,
      walkIn,
      serviceName: row.serviceName,
      customerName: row.customerName ?? row.walkInName,
      phone: row.phone,
      email: owner && needsNewBarber && !row.phone ? row.email : null,
      needsNewBarber,
      replacements:
        owner && needsNewBarber
          ? await findReplacements(db, { ...row, barberId }, now)
          : [],
    });
  }

  return { barberId, barberName: barber.name, date, today, hours, timeOff: off as Day["timeOff"], appointments: list };
}
