// placeBooking and the confirmation lookup against a real Postgres, through a
// login in the app's limited role (see docs/testing.md).
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  appointments,
  barberServices,
  barbers,
  services,
  workingHours,
} from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { getConfirmation } from "./confirmation";
import type { BookingDeps } from "./create-booking";
import { placeBooking } from "./submit";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const secret = randomBytes(32);
// Monday 2027-01-04, 07:00 in Toronto. Tuesday the 5th is UTC-5: 10:00 local = 15:00Z.
const NOW = new Date("2027-01-04T12:00:00Z");
const SLOT = "2027-01-05T15:00:00Z";

let serviceId: string;
let danaId: string;
let marcoId: string;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_submit");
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
  const rows = await owner.insert(barbers).values([{ name: "Marco" }, { name: "Dana" }]).returning();
  marcoId = rows.find((r) => r.name === "Marco")!.id;
  danaId = rows.find((r) => r.name === "Dana")!.id;
  serviceId = service.id;
  for (const barberId of [marcoId, danaId]) {
    await owner.insert(barberServices).values({ barberId, serviceId });
    await owner.insert(workingHours).values({ barberId, weekday: 2, startTime: "09:00", endTime: "17:00" });
  }
});

const deps = (): BookingDeps => ({ db: app.db, now: () => NOW, secret, sleep: async () => {} });

const form = (overrides: Record<string, unknown> = {}) => ({
  serviceId,
  barberId: "any",
  startsAt: SLOT,
  submissionId: randomUUID(),
  name: "Sam Rivera",
  email: "sam@example.com",
  phone: "",
  ...overrides,
});

/** The token from a confirmation path. */
const tokenOf = (path: string) => path.split("/").pop()!.split("?")[0];

describe("placeBooking", () => {
  it("books and returns the private confirmation path", async () => {
    const result = await placeBooking(form({ barberId: danaId }), deps());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path).toMatch(/^\/book\/confirmed\/[A-Za-z0-9_-]{43}$/);
  });

  it("marks an any-barber booking in the path, so the page can say who was picked", async () => {
    const result = await placeBooking(form(), deps());
    if (!result.ok) throw new Error(result.reason);
    expect(result.path).toMatch(/^\/book\/confirmed\/[A-Za-z0-9_-]{43}\?barber=any$/);
  });

  it("returns the first booking's path for a repeat submit", async () => {
    const raw = form();
    const first = await placeBooking(raw, deps());
    const again = await placeBooking(raw, deps());
    expect(first).toMatchObject({ ok: true });
    expect("repeat" in first).toBe(false); // a first booking is not a repeat
    expect(again).toMatchObject({ ok: true, path: first.ok ? first.path : "", repeat: { matches: true } });
  });

  it("says what the first booking was when the same submission comes back with other choices", async () => {
    const raw = form({ barberId: danaId });
    const first = await placeBooking(raw, deps());
    // The answer was lost; the customer picked another time and pressed Book.
    const again = await placeBooking({ ...raw, startsAt: "2027-01-05T16:00:00Z" }, deps());
    if (!first.ok || !again.ok) throw new Error("expected both to book");
    expect(again.path).toBe(first.path);
    expect(again.repeat).toEqual({
      startsAt: new Date(SLOT).toISOString(),
      endsAt: new Date(new Date(SLOT).getTime() + 30 * 60_000).toISOString(),
      barberId: danaId,
      matches: false,
    });
    expect(await owner.select().from(appointments)).toHaveLength(1);
  });

  it("answers slot_taken when the barber is busy", async () => {
    await placeBooking(form({ barberId: danaId }), deps());
    expect(await placeBooking(form({ barberId: danaId }), deps())).toEqual({ ok: false, reason: "slot_taken" });
  });

  it("answers slot_taken for any barber only when every barber is busy", async () => {
    await placeBooking(form({ barberId: danaId }), deps());
    expect((await placeBooking(form(), deps())).ok).toBe(true); // Marco is free
    expect(await placeBooking(form(), deps())).toEqual({ ok: false, reason: "slot_taken" });
  });

  it("answers time_not_offered for a time that was never a slot", async () => {
    const result = await placeBooking(form({ startsAt: "2027-01-05T15:07:00Z" }), deps());
    expect(result).toEqual({ ok: false, reason: "time_not_offered" });
  });

  it("answers unavailable, and which part, for an unknown service or a barber who does not offer it", async () => {
    expect(await placeBooking(form({ serviceId: randomUUID() }), deps())).toEqual({
      ok: false,
      reason: "unavailable",
      what: "service",
    });
    await owner.update(barbers).set({ active: false }).where(eq(barbers.id, danaId));
    expect(await placeBooking(form({ barberId: danaId }), deps())).toEqual({
      ok: false,
      reason: "unavailable",
      what: "barber",
    });
  });
});

describe("getConfirmation", () => {
  it("finds the booking by its token and names the assigned barber", async () => {
    const result = await placeBooking(form({ barberId: danaId }), deps());
    if (!result.ok) throw new Error(result.reason);
    const booking = await getConfirmation(app.db, tokenOf(result.path));
    expect(booking).toMatchObject({
      serviceName: "Haircut",
      durationMinutes: 30,
      priceCents: 3500,
      barberName: "Dana",
      customerName: "Sam Rivera",
    });
    expect(booking?.startsAt.toISOString()).toBe("2027-01-05T15:00:00.000Z");
    expect(booking?.endsAt.toISOString()).toBe("2027-01-05T15:30:00.000Z");
  });

  it("names the barber picked for an any-barber booking", async () => {
    const result = await placeBooking(form(), deps());
    if (!result.ok) throw new Error(result.reason);
    const booking = await getConfirmation(app.db, tokenOf(result.path));
    expect(["Marco", "Dana"]).toContain(booking?.barberName);
  });

  it("finds nothing for an unknown, malformed or empty token", async () => {
    await placeBooking(form(), deps());
    expect(await getConfirmation(app.db, "A".repeat(43))).toBeUndefined();
    expect(await getConfirmation(app.db, "short")).toBeUndefined();
    expect(await getConfirmation(app.db, "")).toBeUndefined();
    expect(await getConfirmation(app.db, "' OR 1=1 --")).toBeUndefined();
    expect(await getConfirmation(app.db, "A".repeat(44))).toBeUndefined();
  });

  it("finds nothing for a cancelled booking", async () => {
    const result = await placeBooking(form({ barberId: danaId }), deps());
    if (!result.ok) throw new Error(result.reason);
    await owner.update(appointments).set({ status: "cancelled" });
    expect(await getConfirmation(app.db, tokenOf(result.path))).toBeUndefined();
  });

  it("does not return contact details", async () => {
    const result = await placeBooking(form({ barberId: danaId, phone: "416 555 0123" }), deps());
    if (!result.ok) throw new Error(result.reason);
    const booking = await getConfirmation(app.db, tokenOf(result.path));
    const text = JSON.stringify(booking);
    expect(text).not.toContain("sam@example.com");
    expect(text).not.toContain("555");
  });
});
