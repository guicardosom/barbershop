// Deleting a customer's details on request (D-51, D-101). The visits stay, with
// no one's name, email or phone on them. Nothing here logs.
//
// There is one customer row per booking (D-33), so a person is every row with
// their email. Walk-in names are not covered: a walk-in has no email to find.
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db, Tx } from "../booking/queries";
import type { StaffActor, StaffDeps } from "../booking/time-off";
import { appointments, barbers, customers, emails, services } from "../db/schema";
import { anonymizeInput, customerSearchInput } from "./input";
import { inTransaction, type Refusal } from "./write";

export const DELETED_NAME = "Deleted customer";

export type CustomerVisit = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: "booked" | "completed" | "cancelled" | "no_show";
  serviceName: string;
  barberName: string;
};

export type CustomerMatch = {
  /** Sent back when anonymizing, so only what was shown is changed. */
  customerIds: string[];
  names: string[];
  /** The latest one given, or null. */
  phone: string | null;
  /** Newest first. */
  visits: CustomerVisit[];
  /** A visit still to come or going on: nothing can be deleted yet. */
  upcoming: boolean;
};

export type AnonymizeResult =
  | { ok: true }
  | Refusal
  | { ok: false; reason: "upcoming" }
  /** The records are not the ones the screen showed. Nothing was saved. */
  | { ok: false; reason: "confirm"; match: CustomerMatch };

async function findMatch(db: Db | Tx, email: string, now: Date, lock: boolean) {
  const rowsQuery = db
    .select({ id: customers.id, name: customers.name, phone: customers.phone })
    .from(customers)
    .where(sql`lower(${customers.email}) = ${email}`)
    .orderBy(asc(customers.createdAt), asc(customers.id));
  const rows = await (lock ? rowsQuery.for("update") : rowsQuery);
  if (rows.length === 0) return undefined;

  const customerIds = rows.map((r) => r.id);
  if (lock) {
    await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(inArray(appointments.customerId, customerIds))
      .for("update");
  }
  const visits = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      serviceName: services.name,
      barberName: barbers.name,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .where(inArray(appointments.customerId, customerIds))
    .orderBy(desc(appointments.startsAt));
  return {
    customerIds,
    names: [...new Set(rows.map((r) => r.name))],
    phone: rows.findLast((r) => r.phone)?.phone ?? null,
    visits,
    upcoming: visits.some((v) => v.status === "booked" && v.endsAt > now),
  };
}

export async function findCustomer(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<{ ok: true; match: CustomerMatch | null } | Refusal> {
  const parsed = customerSearchInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const match = await findMatch(deps.db, parsed.data.email, deps.now(), false);
  return { ok: true, match: match ?? null };
}

export async function anonymizeCustomer(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<AnonymizeResult> {
  const parsed = anonymizeInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { email, seen } = parsed.data;

  return inTransaction("Deleting the details", deps, async (tx): Promise<AnonymizeResult> => {
    const match = await findMatch(tx, email, deps.now(), true);
    if (!match) return { ok: false, reason: "not_found" };
    if (match.upcoming) return { ok: false, reason: "upcoming" };
    const shown = match.customerIds.every((id) => seen.includes(id));
    if (!shown) return { ok: false, reason: "confirm", match };

    await tx
      .update(customers)
      .set({ name: DELETED_NAME, email: "", phone: null })
      .where(inArray(customers.id, match.customerIds));
    if (match.visits.length > 0) {
      await tx
        .update(emails)
        .set({ status: "skipped" })
        .where(
          and(
            inArray(emails.appointmentId, match.visits.map((v) => v.id)),
            eq(emails.status, "pending"),
          ),
        );
    }
    return { ok: true };
  });
}
