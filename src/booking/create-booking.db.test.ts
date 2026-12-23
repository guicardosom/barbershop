// createBooking against a real Postgres (F2, F3, F4), with no mocks.
// Every booking goes through a login in the app's limited role, which proves
// the booking code works without owner permissions. Setup and the time-off
// path (built in step 7) use the owner connection.
// Runs against the local test database only (see docs/testing.md).
import { randomBytes, randomUUID } from "node:crypto";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../db/schema";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appointments,
  barberServices,
  barbers,
  customers,
  emails,
  services,
  timeOff,
  workingHours,
} from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { assertSafeTestDatabaseUrl } from "../db/test-db-guard";
import { createBooking, type BookingDeps } from "./create-booking";
import { manageTokenHash, submissionHash } from "./manage-token";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const secret = randomBytes(32);
// Monday 2027-01-04, 07:00 in Toronto. The slots below are on Tuesday the 5th,
// when Toronto is UTC-5: 10:00 local = 15:00Z.
const NOW = new Date("2027-01-04T12:00:00Z");
const SLOT = "2027-01-05T15:00:00Z";

let serviceId: string;
let barberIds: Record<"ana" | "ben" | "cam", string>;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_booking");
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
  // Inserted out of name order, so "ties by name" is not insertion order.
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

function deps(overrides: Partial<BookingDeps> = {}): BookingDeps {
  return { db: app.db, now: () => NOW, secret, sleep: async () => {}, ...overrides };
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    serviceId,
    barberId: barberIds.ana,
    startsAt: SLOT,
    submissionId: randomUUID(),
    name: "Sam Rivera",
    email: "sam@example.com",
    phone: "",
    ...overrides,
  };
}

/** An existing appointment, as a walk-in so no customer is needed. */
async function existing(barberId: string, start: string, status: "booked" | "cancelled" = "booked") {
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

async function countAppointments() {
  const [row] = await owner.select({ n: sql<number>`count(*)::int` }).from(appointments);
  return row.n;
}

/**
 * How step 7 must add time off: lock the barber's row first, then refuse if
 * an appointment overlaps (the real screen will warn and ask instead).
 */
async function addTimeOff(
  barberId: string,
  start: Date,
  end: Date,
  beforeInsert?: () => Promise<void>,
): Promise<boolean> {
  return owner.transaction(async (tx) => {
    await tx.select({ id: barbers.id }).from(barbers).where(eq(barbers.id, barberId)).for("update");
    const clash = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.barberId, barberId),
          sql`${appointments.status} <> 'cancelled'`,
          sql`tstzrange(${appointments.startsAt}, ${appointments.endsAt}, '[)') && tstzrange(${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz, '[)')`,
        ),
      );
    if (clash.length > 0) return false;
    await beforeInsert?.();
    await tx.insert(timeOff).values({ barberId, startsAt: start, endsAt: end });
    return true;
  });
}

describe("createBooking", () => {
  it("books a free slot with the app's limited role", async () => {
    const body = request({ phone: "416 555 0100" });
    const result = await createBooking(body, deps());
    expect(result).toMatchObject({ ok: true, barberId: barberIds.ana, repeated: false });
    if (!result.ok) return;

    // Only hashes of the submission id and the token are stored.
    const { rows } = await pool.query("SELECT row_to_json(a)::text AS json FROM appointments a");
    expect(rows[0].json).not.toContain(body.submissionId);
    expect(rows[0].json).not.toContain(result.manageToken);

    const [row] = await owner.select().from(appointments);
    expect(row).toMatchObject({
      id: result.appointmentId,
      source: "online",
      status: "booked",
      priceCents: 3500,
      startsAt: new Date(SLOT),
      endsAt: new Date("2027-01-05T15:30:00Z"),
      manageTokenHash: manageTokenHash(result.manageToken),
      submissionHash: submissionHash(body.submissionId),
    });
    const [customer] = await owner.select().from(customers);
    expect(customer).toMatchObject({ id: row.customerId, name: "Sam Rivera", phone: "416 555 0100" });
  });

  it("lets exactly one of many simultaneous requests for a slot win", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => createBooking(request(), deps())),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "slot_taken")).toHaveLength(9);
    expect(await countAppointments()).toBe(1);
  });

  describe("repeat submits", () => {
    it("returns the first booking when the same submission comes again", async () => {
      const body = request();
      const first = await createBooking(body, deps());
      const again = await createBooking(body, deps());
      expect(first.ok && again.ok).toBe(true);
      if (!first.ok || !again.ok) return;
      expect(again).toMatchObject({
        appointmentId: first.appointmentId,
        manageToken: first.manageToken,
        repeated: true,
      });
      expect(await countAppointments()).toBe(1);
      expect(await owner.$count(customers)).toBe(1);
      expect(again).toMatchObject({ matchesRequest: true });
      expect(first).toMatchObject({ repeated: false, matchesRequest: true });
    });

    describe("a repeat that asks for something else says so (matchesRequest false)", () => {
      const sameThing = (submissionId: string, changes: Record<string, unknown> = {}) =>
        request({ submissionId, ...changes });

      async function repeatWith(changes: Record<string, unknown>) {
        const submissionId = randomUUID();
        const first = await createBooking(sameThing(submissionId), deps());
        expect(first.ok).toBe(true);
        const again = await createBooking(sameThing(submissionId, changes), deps());
        if (!again.ok) throw new Error(again.reason);
        expect(again.repeated).toBe(true);
        expect(await countAppointments()).toBe(1); // never a second booking
        return again.matchesRequest;
      }

      it("matches when only the case of the email differs", async () => {
        expect(await repeatWith({ email: "SAM@Example.com" })).toBe(true);
      });

      it("matches an any-barber retry of a named-barber booking", async () => {
        expect(await repeatWith({ barberId: "any" })).toBe(true);
      });

      it("does not match another time", async () => {
        expect(await repeatWith({ startsAt: "2027-01-05T16:00:00Z" })).toBe(false);
      });

      it("does not match another barber", async () => {
        expect(await repeatWith({ barberId: barberIds.ben })).toBe(false);
      });

      it.each([
        ["email", { email: "other@example.com" }],
        ["name", { name: "Alex Rivera" }],
        ["phone", { phone: "416 555 0148" }],
      ])("does not match another %s", async (_field, changes) => {
        expect(await repeatWith(changes)).toBe(false);
      });

      it("does not match another service with the same length and start time", async () => {
        const [other] = await owner
          .insert(services)
          .values({ name: "Skin fade", durationMinutes: 30, priceCents: 4000 })
          .returning();
        for (const barberId of Object.values(barberIds)) {
          await owner.insert(barberServices).values({ barberId, serviceId: other.id });
        }
        expect(await repeatWith({ serviceId: other.id })).toBe(false);
      });
    });

    it.each(["specific barber", "any barber"])(
      "books once for simultaneous double taps (%s)",
      async (kind) => {
        const body = request(kind === "any barber" ? { barberId: "any" } : {});
        const results = await Promise.all(
          Array.from({ length: 5 }, () => createBooking(body, deps())),
        );
        const ids = new Set(results.map((r) => (r.ok ? r.appointmentId : r.reason)));
        expect(ids.size).toBe(1);
        expect(results.every((r) => r.ok)).toBe(true);
        expect(await countAppointments()).toBe(1);
        expect(await owner.$count(customers)).toBe(1);
      },
    );
  });

  it("never lets time off and a booking overlap when created together", async () => {
    // 16 rounds, each on its own half hour, racing a booking against time off.
    for (let round = 0; round < 16; round++) {
      const start = new Date(Date.parse("2027-01-05T14:00:00Z") + round * 30 * 60_000);
      const end = new Date(start.getTime() + 30 * 60_000);
      const [booking, offAdded] = await Promise.all([
        createBooking(request({ startsAt: start.toISOString() }), deps()),
        addTimeOff(barberIds.ana, start, end),
      ]);
      expect(Number(booking.ok) + Number(offAdded)).toBe(1);
    }
  });

  // The race above depends on timing. This one does not: time off has checked
  // and is about to insert when the booking arrives. Without the barber lock
  // the booking would not see the uncommitted time off, and both would succeed.
  it("waits for time off that is being added, then sees it", async () => {
    let signalChecked!: () => void;
    const checked = new Promise<void>((resolve) => (signalChecked = resolve));
    const adding = addTimeOff(barberIds.ana, new Date(SLOT), new Date("2027-01-05T16:00:00Z"), async () => {
      signalChecked();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await checked;
    const booking = await createBooking(request(), deps());
    expect(await adding).toBe(true);
    expect(booking).toEqual({ ok: false, reason: "slot_taken" });
    expect(await countAppointments()).toBe(0);
  });

  it("refuses a slot inside time off", async () => {
    await owner.insert(timeOff).values({
      barberId: barberIds.ana,
      startsAt: new Date("2027-01-05T14:45:00Z"),
      endsAt: new Date("2027-01-05T15:15:00Z"),
    });
    expect(await createBooking(request(), deps())).toEqual({ ok: false, reason: "slot_taken" });
  });

  describe("any barber", () => {
    it("picks the barber with the fewest appointments that day, not counting cancelled", async () => {
      await existing(barberIds.ana, "2027-01-05T14:00:00Z");
      await existing(barberIds.ben, "2027-01-05T14:00:00Z");
      await existing(barberIds.cam, "2027-01-05T14:00:00Z", "cancelled");
      await existing(barberIds.cam, "2027-01-05T16:00:00Z", "cancelled");
      // Another day does not count either.
      await existing(barberIds.cam, "2027-01-06T14:00:00Z");
      const result = await createBooking(request({ barberId: "any" }), deps());
      expect(result).toMatchObject({ ok: true, barberId: barberIds.cam });
    });

    it("breaks ties by name", async () => {
      const result = await createBooking(request({ barberId: "any" }), deps());
      expect(result).toMatchObject({ ok: true, barberId: barberIds.ana });
    });

    it("moves to the next barber when the first is busy at that time", async () => {
      await owner.insert(timeOff).values({
        barberId: barberIds.ana,
        startsAt: new Date(SLOT),
        endsAt: new Date("2027-01-05T16:00:00Z"),
      });
      const result = await createBooking(request({ barberId: "any" }), deps());
      expect(result).toMatchObject({ ok: true, barberId: barberIds.ben });
    });

    it("spreads simultaneous requests over the barbers, then answers slot taken", async () => {
      const results = await Promise.all(
        Array.from({ length: 4 }, () => createBooking(request({ barberId: "any" }), deps())),
      );
      const booked = results.filter((r) => r.ok);
      expect(new Set(booked.map((r) => r.ok && r.barberId)).size).toBe(3);
      expect(results.filter((r) => !r.ok && r.reason === "slot_taken")).toHaveLength(1);
    });

    it("ignores inactive barbers and those who do not offer the service", async () => {
      await owner.update(barbers).set({ active: false }).where(eq(barbers.id, barberIds.ana));
      await owner.delete(barberServices).where(eq(barberServices.barberId, barberIds.ben));
      const result = await createBooking(request({ barberId: "any" }), deps());
      expect(result).toMatchObject({ ok: true, barberId: barberIds.cam });
    });
  });

  describe("refuses", () => {
    // All on the Tuesday, inside working hours unless the case says otherwise.
    it.each([
      ["off the quarter hour", "2027-01-05T15:10:00Z", NOW],
      ["outside working hours", "2027-01-05T13:00:00Z", NOW],
      ["less than 1 hour ahead", SLOT, new Date("2027-01-05T14:01:00Z")],
      ["more than 30 days ahead", SLOT, new Date("2026-12-06T14:59:00Z")],
    ])("a time %s as not offered, for one barber or any", async (_, startsAt, now) => {
      for (const barberId of [barberIds.ana, "any"]) {
        expect(
          await createBooking(request({ startsAt, barberId }), deps({ now: () => now })),
        ).toEqual({ ok: false, reason: "time_not_offered" });
      }
      expect(await countAppointments()).toBe(0);
    });

    it("a time outside one barber's hours as not offered, even when it is busy too", async () => {
      // Ana stops at 12:00 on Tuesdays; 13:00 local is taken by a walk-in anyway.
      await owner.update(workingHours).set({ endTime: "12:00" }).where(eq(workingHours.barberId, barberIds.ana));
      await existing(barberIds.ana, "2027-01-05T18:00:00Z");
      expect(
        await createBooking(request({ startsAt: "2027-01-05T18:00:00Z" }), deps()),
      ).toEqual({ ok: false, reason: "time_not_offered" });
    });

    it("with any barber, as taken when at least one barber works then but all are busy", async () => {
      // Only Cam works at 16:00 local; Cam is booked.
      await owner
        .update(workingHours)
        .set({ endTime: "12:00" })
        .where(sql`${workingHours.barberId} <> ${barberIds.cam}`);
      await existing(barberIds.cam, "2027-01-05T21:00:00Z");
      expect(
        await createBooking(request({ startsAt: "2027-01-05T21:00:00Z", barberId: "any" }), deps()),
      ).toEqual({ ok: false, reason: "slot_taken" });
    });

    it("but books the same slot exactly 1 hour and exactly 30 days ahead", async () => {
      for (const now of [new Date("2027-01-05T14:00:00Z"), new Date("2026-12-06T15:00:00Z")]) {
        await owner.delete(emails);
        await owner.delete(appointments);
        const result = await createBooking(request(), deps({ now: () => now }));
        expect(result).toMatchObject({ ok: true });
      }
    });

    it("invalid input, an inactive service and an unknown barber", async () => {
      expect(await createBooking(request({ email: "nope" }), deps())).toEqual({
        ok: false,
        reason: "invalid_input",
      });
      expect(await createBooking(request({ barberId: randomUUID() }), deps())).toEqual({
        ok: false,
        reason: "unknown_barber",
      });
      await owner.update(services).set({ active: false });
      expect(await createBooking(request(), deps())).toEqual({
        ok: false,
        reason: "unknown_service",
      });
      expect(await countAppointments()).toBe(0);
    });
  });

  describe("deadlocks", () => {
    const deadlock = () => Object.assign(new Error("deadlock detected"), { code: "40P01" });

    it("retries after a deadlock, then books", async () => {
      const sleep = vi.fn(async () => {});
      let failures = 2;
      const afterLock = async () => {
        if (failures-- > 0) throw deadlock();
      };
      const result = await createBooking(request(), deps({ sleep, afterLock }));
      expect(result).toMatchObject({ ok: true });
      expect(sleep).toHaveBeenCalledTimes(2);
      expect(await countAppointments()).toBe(1);
    });

    it("answers slot taken when it still deadlocks after the retries", async () => {
      const sleep = vi.fn(async () => {});
      const afterLock = async () => {
        throw deadlock();
      };
      expect(await createBooking(request(), deps({ sleep, afterLock }))).toEqual({
        ok: false,
        reason: "slot_taken",
      });
      expect(sleep).toHaveBeenCalledTimes(3);
      expect(await countAppointments()).toBe(0);
    });
  });

  it("makes database errors safe outside the transaction too", async () => {
    // A login with no table permissions: the first read fails for real.
    const login = "barbershop_test_no_grants";
    const password = randomBytes(24).toString("base64url");
    await pool.query(`DROP ROLE IF EXISTS ${login}`);
    await pool.query(`CREATE ROLE ${login} LOGIN PASSWORD '${password}'`);
    const url = new URL(assertSafeTestDatabaseUrl(process.env.TEST_DATABASE_URL));
    url.username = login;
    url.password = password;
    const noGrants = new Pool({ connectionString: url.toString() });
    try {
      const error = await createBooking(request(), deps({ db: drizzle(noGrants, { schema }) })).catch(
        (e: unknown) => e,
      );
      // 42P01 or 42501, depending on schema access: either way only the code is left.
      expect(String(error)).toMatch(/^Error: Booking failed \(Postgres 42(P01|501)\)$/);
    } finally {
      await noGrants.end();
      await pool.query(`DROP ROLE IF EXISTS ${login}`);
    }
  });

  it("hides query parameters (personal data) in unexpected database errors", async () => {
    const afterLock = async () => {
      throw new DrizzleQueryError("insert into customers ...", ["Sam Rivera", "sam@example.com"],
        Object.assign(new Error("boom"), { code: "57014" }));
    };
    const error = await createBooking(request(), deps({ afterLock })).catch((e: unknown) => e);
    expect(String(error)).toBe("Error: Booking failed (Postgres 57014)");
  });
});
