// The owner's services (F10). Deactivated, never deleted (D-35). Bookings keep
// the price and length they were made with (D-34), so nothing here touches them
// or emails anyone.
import { and, asc, count, eq, gt, max, ne, sql } from "drizzle-orm";
import type { Db, Tx } from "../booking/queries";
import type { StaffActor, StaffDeps } from "../booking/time-off";
import { appointments, services } from "../db/schema";
import { newServiceInput, serviceActiveInput, serviceInput } from "./input";
import { inTransaction, lockNames, type Refusal } from "./write";

export type SaveServiceResult =
  | { ok: true; id: string }
  | Refusal
  | { ok: false; reason: "duplicate_name" };

/** Every service in the booking screen's order, with its bookings still to come. */
export async function listServices(db: Db, now: Date) {
  return db
    .select({
      id: services.id,
      name: services.name,
      durationMinutes: services.durationMinutes,
      priceCents: services.priceCents,
      active: services.active,
      upcoming: count(appointments.id),
    })
    .from(services)
    .leftJoin(
      appointments,
      and(
        eq(appointments.serviceId, services.id),
        eq(appointments.status, "booked"),
        gt(appointments.startsAt, now),
      ),
    )
    .groupBy(services.id)
    .orderBy(asc(services.sortOrder), asc(services.name));
}

async function nameTaken(tx: Tx, name: string, exceptId?: string) {
  const rows = await tx
    .select({ id: services.id })
    .from(services)
    .where(
      and(
        sql`lower(${services.name}) = lower(${name})`,
        exceptId ? ne(services.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function createService(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<SaveServiceResult> {
  const parsed = newServiceInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };

  return inTransaction("Adding the service", deps, async (tx): Promise<SaveServiceResult> => {
    await lockNames(tx, "services");
    if (await nameTaken(tx, parsed.data.name)) return { ok: false, reason: "duplicate_name" };
    const [{ last }] = await tx.select({ last: max(services.sortOrder) }).from(services);
    const [row] = await tx
      .insert(services)
      .values({ ...parsed.data, sortOrder: (last ?? 0) + 1 })
      .returning({ id: services.id });
    return { ok: true, id: row.id };
  });
}

export async function updateService(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<SaveServiceResult> {
  const parsed = serviceInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { serviceId, ...values } = parsed.data;

  return inTransaction("Saving the service", deps, async (tx): Promise<SaveServiceResult> => {
    await lockNames(tx, "services");
    if (await nameTaken(tx, values.name, serviceId)) return { ok: false, reason: "duplicate_name" };
    const [row] = await tx
      .update(services)
      .set(values)
      .where(eq(services.id, serviceId))
      .returning({ id: services.id });
    return row ? { ok: true, id: row.id } : { ok: false, reason: "not_found" };
  });
}

export async function setServiceActive(
  raw: unknown,
  staff: StaffActor,
  deps: StaffDeps,
): Promise<{ ok: true } | Refusal> {
  const parsed = serviceActiveInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  if (staff.role !== "owner") return { ok: false, reason: "forbidden" };
  const { serviceId, active } = parsed.data;

  return inTransaction("Saving the service", deps, async (tx): Promise<{ ok: true } | Refusal> => {
    const [row] = await tx
      .update(services)
      .set({ active })
      .where(eq(services.id, serviceId))
      .returning({ id: services.id });
    return row ? { ok: true } : { ok: false, reason: "not_found" };
  });
}
