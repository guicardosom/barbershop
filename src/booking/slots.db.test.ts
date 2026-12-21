// Free slots and the lists for the booking screens, against a real Postgres.
// Every read goes through a login in the app's limited role, so this also
// proves the reads need nothing beyond the app's grants.
// Runs against the local test database only (see docs/testing.md).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  appointments,
  barberServices,
  barbers,
  services,
  timeOff,
  workingHours,
} from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { listActiveServices, listBarbersForService, listServiceBarbers } from "./queries";
import { listSlots, type SlotsDeps } from "./slots";
import { eq } from "drizzle-orm";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

// Monday 2027-01-04, 07:00 in Toronto. Tuesday the 5th is UTC-5: 10:00 local = 15:00Z.
const NOW = new Date("2027-01-04T12:00:00Z");
const TUESDAY = "2027-01-05";
const TEN = "2027-01-05T15:00:00.000Z";

let serviceId: string;
let barberIds: Record<"ana" | "ben" | "cam", string>;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_slots");
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
  const [service] = await owner
    .insert(services)
    .values({ name: "Haircut", durationMinutes: 30, priceCents: 3500 })
    .returning();
  const rows = await owner
    .insert(barbers)
    .values([{ name: "Cam" }, { name: "Ana" }, { name: "Ben" }])
    .returning();
  const byName = Object.fromEntries(rows.map((r) => [r.name.toLowerCase(), r.id]));
  barberIds = { ana: byName.ana, ben: byName.ben, cam: byName.cam };
  serviceId = service.id;
  for (const barberId of Object.values(barberIds)) {
    await owner.insert(barberServices).values({ barberId, serviceId });
    // Tuesday (2) 09:00-17:00.
    await owner.insert(workingHours).values({ barberId, weekday: 2, startTime: "09:00", endTime: "17:00" });
  }
});

const deps = (): SlotsDeps => ({ db: app.db, now: () => NOW });

async function slotsFor(barberId: string, date = TUESDAY, id = serviceId) {
  const result = await listSlots({ serviceId: id, barberId, date }, deps());
  if (!result.ok) throw new Error(`expected slots, got ${result.reason}`);
  return result.slots.map((s) => s.toISOString());
}

async function book(barberId: string, start: string, status: "booked" | "cancelled" = "booked") {
  const startsAt = new Date(start);
  await owner.insert(appointments).values({
    barberId,
    serviceId,
    source: "walk_in",
    walkInName: "Walk-in",
    status,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60_000),
    priceCents: 3500,
  });
}

describe("listSlots", () => {
  it("lists quarter-hour starts that fit the service inside working hours", async () => {
    const slots = await slotsFor(barberIds.ana);
    expect(slots[0]).toBe("2027-01-05T14:00:00.000Z"); // 9:00
    expect(slots.at(-1)).toBe("2027-01-05T21:30:00.000Z"); // 16:30, ends at 17:00
    expect(slots).toHaveLength(31);
  });

  it("leaves out a time the named barber has taken, but not for another barber", async () => {
    await book(barberIds.ana, TEN);
    expect(await slotsFor(barberIds.ana)).not.toContain(TEN);
    expect(await slotsFor(barberIds.ben)).toContain(TEN);
  });

  it("does not count a cancelled appointment", async () => {
    await book(barberIds.ana, TEN, "cancelled");
    expect(await slotsFor(barberIds.ana)).toContain(TEN);
  });

  it("offers a time to any barber while at least one barber is free, then stops", async () => {
    await book(barberIds.ana, TEN);
    await book(barberIds.ben, TEN);
    expect(await slotsFor("any")).toContain(TEN);
    await book(barberIds.cam, TEN);
    expect(await slotsFor("any")).not.toContain(TEN);
  });

  it("removes times covered by time off", async () => {
    await owner.insert(timeOff).values({
      barberId: barberIds.ana,
      startsAt: new Date("2027-01-05T15:00:00Z"),
      endsAt: new Date("2027-01-05T16:00:00Z"),
    });
    const slots = await slotsFor(barberIds.ana);
    expect(slots).not.toContain(TEN);
    expect(slots).not.toContain("2027-01-05T15:30:00.000Z");
    expect(slots).toContain("2027-01-05T16:00:00.000Z");
  });

  it("ignores an inactive barber for any barber and refuses them by name", async () => {
    await owner.update(barbers).set({ active: false }).where(eq(barbers.id, barberIds.ana));
    await book(barberIds.ben, TEN);
    await book(barberIds.cam, TEN);
    expect(await slotsFor("any")).not.toContain(TEN);
    const result = await listSlots({ serviceId, barberId: barberIds.ana, date: TUESDAY }, deps());
    expect(result).toEqual({ ok: false, reason: "unknown_barber" });
  });

  it("refuses a barber who does not offer the service", async () => {
    const [other] = await owner
      .insert(services)
      .values({ name: "Beard trim", durationMinutes: 20, priceCents: 2000 })
      .returning();
    const result = await listSlots({ serviceId: other.id, barberId: barberIds.ana, date: TUESDAY }, deps());
    expect(result).toEqual({ ok: false, reason: "unknown_barber" });
  });

  it("refuses an unknown or inactive service and bad input", async () => {
    expect(await listSlots({ serviceId: randomUUID(), barberId: "any", date: TUESDAY }, deps())).toEqual({
      ok: false,
      reason: "unknown_service",
    });
    await owner.update(services).set({ active: false }).where(eq(services.id, serviceId));
    expect(await listSlots({ serviceId, barberId: "any", date: TUESDAY }, deps())).toEqual({
      ok: false,
      reason: "unknown_service",
    });
    for (const bad of [
      { serviceId: "nope", barberId: "any", date: TUESDAY },
      { serviceId, barberId: "someone", date: TUESDAY },
      { serviceId, barberId: "any", date: "2027-02-30" },
      { serviceId, barberId: "any", date: "tomorrow" },
      null,
    ]) {
      expect(await listSlots(bad, deps())).toEqual({ ok: false, reason: "invalid_input" });
    }
  });

  it("returns nothing outside the booking window or on a day off", async () => {
    expect(await slotsFor("any", "2027-01-03")).toEqual([]); // past, and a Sunday
    expect(await slotsFor("any", "2027-03-02")).toEqual([]); // more than 30 days ahead
    expect(await slotsFor("any", "2027-01-06")).toEqual([]); // Wednesday: no working hours
  });

  it("does not offer a time less than an hour ahead", async () => {
    // 07:00 shop time now, so 08:00 is the earliest start. Open from 07:30.
    await owner
      .update(workingHours)
      .set({ startTime: "07:30" })
      .where(eq(workingHours.barberId, barberIds.ana));
    const tuesdayNow = { db: app.db, now: () => new Date("2027-01-05T12:00:00Z") };
    const result = await listSlots({ serviceId, barberId: barberIds.ana, date: TUESDAY }, tuesdayNow);
    if (!result.ok) throw new Error(result.reason);
    expect(result.slots[0].toISOString()).toBe("2027-01-05T13:00:00.000Z"); // 8:00
  });

  it("keeps 9 a.m. on the day daylight saving starts", async () => {
    // Sunday 2027-03-14: the clocks jump at 2:00, so UTC-4 applies from 3:00.
    for (const barberId of Object.values(barberIds)) {
      await owner.insert(workingHours).values({ barberId, weekday: 7, startTime: "09:00", endTime: "17:00" });
    }
    const early: SlotsDeps = { db: app.db, now: () => new Date("2027-03-08T15:00:00Z") };
    const result = await listSlots({ serviceId, barberId: "any", date: "2027-03-14" }, early);
    if (!result.ok) throw new Error(result.reason);
    expect(result.slots[0].toISOString()).toBe("2027-03-14T13:00:00.000Z"); // 9:00 at UTC-4
    expect(result.slots.at(-1)?.toISOString()).toBe("2027-03-14T20:30:00.000Z"); // 16:30
  });
});

describe("lists for the booking screens", () => {
  it("lists active services only", async () => {
    await owner.insert(services).values({ name: "Old cut", durationMinutes: 30, priceCents: 1000, active: false });
    const list = await listActiveServices(app.db);
    expect(list.map((s) => s.name)).toEqual(["Haircut"]);
  });

  it("orders services by sort_order, then by name", async () => {
    await owner.update(services).set({ sortOrder: 2 }).where(eq(services.id, serviceId)); // Haircut
    await owner.insert(services).values([
      { name: "Kids cut", durationMinutes: 25, priceCents: 2500, sortOrder: 4 },
      { name: "Beard trim", durationMinutes: 20, priceCents: 2000, sortOrder: 1 },
      { name: "Combo", durationMinutes: 50, priceCents: 5000, sortOrder: 2 },
    ]);
    const list = await listActiveServices(app.db);
    // Same sort_order (2): "Combo" before "Haircut" by name.
    expect(list.map((s) => s.name)).toEqual(["Beard trim", "Combo", "Haircut", "Kids cut"]);
  });

  it("lists active barbers who offer the service, by name", async () => {
    await owner.update(barbers).set({ active: false }).where(eq(barbers.id, barberIds.ben));
    const [other] = await owner
      .insert(services)
      .values({ name: "Beard trim", durationMinutes: 20, priceCents: 2000 })
      .returning();
    await owner.delete(barberServices).where(eq(barberServices.barberId, barberIds.cam));
    await owner.insert(barberServices).values({ barberId: barberIds.cam, serviceId: other.id });

    expect((await listBarbersForService(app.db, serviceId)).map((b) => b.name)).toEqual(["Ana"]);
    expect((await listBarbersForService(app.db, other.id)).map((b) => b.name)).toEqual(["Cam"]);
  });

  it("lists which active barbers offer which active services", async () => {
    await owner.update(barbers).set({ active: false }).where(eq(barbers.id, barberIds.ben));
    const rows = await listServiceBarbers(app.db);
    expect(rows.map((r) => r.name)).toEqual(["Ana", "Cam"]);
    expect(new Set(rows.map((r) => r.serviceId))).toEqual(new Set([serviceId]));
    await owner.update(services).set({ active: false }).where(eq(services.id, serviceId));
    expect(await listServiceBarbers(app.db)).toEqual([]);
  });
});
