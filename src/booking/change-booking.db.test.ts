// Cancel and reschedule against a real Postgres, as the app's limited role.
// Runs against the local test database only (see docs/testing.md).
import { randomBytes, randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appointments, barberServices, barbers, emails, services, workingHours } from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { cancelBooking, rescheduleBooking, type ChangeDeps } from "./change-booking";
import { queueReminders } from "../email/queue";
import { createBooking } from "./create-booking";
import { getManagedBooking } from "./managed-booking";
import { listSlots } from "./slots";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const secret = randomBytes(32);
// Monday 2027-01-04, 07:00 in Toronto. The bookings are on Tuesday the 5th.
const NOW = new Date("2027-01-04T12:00:00Z");
const AT_10 = "2027-01-05T15:00:00Z";
const AT_10_15 = "2027-01-05T15:15:00Z";
const AT_11 = "2027-01-05T16:00:00Z";

let serviceId: string;
let ana: string;
let ben: string;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_change");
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
  const rows = await owner.insert(barbers).values([{ name: "Ana" }, { name: "Ben" }]).returning();
  serviceId = service.id;
  [ana, ben] = rows.map((r) => r.id);
  for (const barberId of [ana, ben]) {
    await owner.insert(barberServices).values({ barberId, serviceId });
    await owner.insert(workingHours).values({ barberId, weekday: 2, startTime: "09:00", endTime: "17:00" });
  }
});

async function book(startsAt = AT_10, barberId = ana) {
  const result = await createBooking(
    { serviceId, barberId, startsAt, submissionId: randomUUID(), name: "Sam", email: "sam@example.com" },
    { db: app.db, now: () => NOW, secret },
  );
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function deps(now = NOW) {
  const queued: string[] = [];
  const value: ChangeDeps = { db: app.db, now: () => now, onEmailQueued: (id) => queued.push(id) };
  return { ...value, queued };
}

function move(token: string, overrides: Record<string, unknown> = {}) {
  return { token, currentStartsAt: AT_10, currentBarberId: ana, barberId: ana, startsAt: AT_11, ...overrides };
}

async function appointment(id: string) {
  const [found] = await owner.select().from(appointments).where(eq(appointments.id, id));
  return found;
}

async function emailRows() {
  return owner.select().from(emails).orderBy(asc(emails.createdAt), asc(emails.id));
}

describe("rescheduleBooking", () => {
  it("moves the same appointment and queues one email", async () => {
    const booking = await book();
    const d = deps();
    expect(await rescheduleBooking(move(booking.manageToken, { barberId: ben }), d)).toMatchObject({ ok: true });
    expect(await appointment(booking.appointmentId)).toMatchObject({
      barberId: ben,
      startsAt: new Date(AT_11),
      endsAt: new Date("2027-01-05T16:30:00Z"),
      priceCents: 3500,
      status: "booked",
    });
    expect(await emailRows()).toMatchObject([
      { kind: "confirmation", status: "skipped" },
      {
        kind: "rescheduled",
        status: "pending",
        startsAt: new Date(AT_11),
        previousStartsAt: new Date(AT_10),
        previousBarberId: ana,
      },
    ]);
    expect(d.queued).toHaveLength(1);

    // The same request again changes nothing and queues nothing.
    expect(await rescheduleBooking(move(booking.manageToken, { barberId: ben }), d)).toMatchObject({
      ok: true,
      moved: { barberId: ben, barberName: "Ben", startsAt: new Date(AT_11) },
    });
    expect(d.queued).toHaveLength(1);
  });

  it("can move to a time that overlaps itself, keeping its booked length and price", async () => {
    const booking = await book();
    await owner.update(services).set({ durationMinutes: 60, priceCents: 9900 });
    const result = await rescheduleBooking(move(booking.manageToken, { startsAt: AT_10_15 }), deps());
    expect(result).toMatchObject({ ok: true });
    expect(await appointment(booking.appointmentId)).toMatchObject({
      endsAt: new Date("2027-01-05T15:45:00Z"),
      priceCents: 3500,
    });
  });

  it("offers the booking's own time in the slot list only while moving it", async () => {
    const booking = await book();
    const query = { serviceId, barberId: ana, date: "2027-01-05" };
    const moving = { appointmentId: booking.appointmentId, serviceId, durationMinutes: 30 };
    const plain = await listSlots(query, { db: app.db, now: () => NOW });
    const own = await listSlots(query, { db: app.db, now: () => NOW, moving });
    if (!plain.ok || !own.ok) throw new Error("slots");
    expect(plain.slots).not.toContainEqual(new Date(AT_10_15));
    expect(own.slots).toContainEqual(new Date(AT_10_15));
  });

  it("answers slot taken and time not offered", async () => {
    const booking = await book();
    await book(AT_11);
    expect(await rescheduleBooking(move(booking.manageToken), deps())).toEqual({
      ok: false,
      reason: "slot_taken",
    });
    const night = move(booking.manageToken, { startsAt: "2027-01-05T03:00:00Z" });
    expect(await rescheduleBooking(night, deps())).toEqual({ ok: false, reason: "time_not_offered" });
    expect((await appointment(booking.appointmentId)).startsAt).toEqual(new Date(AT_10));
  });

  it("gives any barber the free one", async () => {
    const booking = await book();
    await book(AT_11, ana);
    expect(await rescheduleBooking(move(booking.manageToken, { barberId: "any" }), deps())).toMatchObject({
      ok: true,
      moved: { barberName: "Ben" },
    });
    expect((await appointment(booking.appointmentId)).barberId).toBe(ben);
  });

  it("lets only one of two bookings take the same new time", async () => {
    const first = await book(AT_10);
    const second = await book(AT_10_15, ben);
    const results = await Promise.all([
      rescheduleBooking(move(first.manageToken), deps()),
      rescheduleBooking(move(second.manageToken, { currentStartsAt: AT_10_15, currentBarberId: ben }), deps()),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ reason: "slot_taken" });
  });

  it("refuses a page that is out of date, and a cancelled booking", async () => {
    const booking = await book();
    const stale = move(booking.manageToken, { currentStartsAt: AT_10_15 });
    expect(await rescheduleBooking(stale, deps())).toEqual({ ok: false, reason: "changed" });
    await cancelBooking(
      { token: booking.manageToken, currentStartsAt: AT_10, currentBarberId: ana },
      deps(),
    );
    expect(await rescheduleBooking(move(booking.manageToken), deps())).toEqual({
      ok: false,
      reason: "cancelled",
    });
  });

  it("says so when the service is no longer offered", async () => {
    const booking = await book();
    await owner.update(services).set({ active: false });
    expect(await rescheduleBooking(move(booking.manageToken), deps())).toEqual({
      ok: false,
      reason: "unknown_service",
    });
  });
});

describe("cancelBooking", () => {
  const cancel = (token: string) => ({ token, currentStartsAt: AT_10, currentBarberId: ana });

  it("cancels, frees the slot and queues one email", async () => {
    const booking = await book();
    const d = deps();
    expect(await cancelBooking(cancel(booking.manageToken), d)).toEqual({ ok: true });
    expect(await cancelBooking(cancel(booking.manageToken), d)).toEqual({ ok: true });
    expect(d.queued).toHaveLength(1);
    expect((await appointment(booking.appointmentId)).status).toBe("cancelled");
    expect(await emailRows()).toMatchObject([
      { kind: "confirmation", status: "skipped" },
      { kind: "cancelled", status: "pending" },
    ]);
    await expect(book()).resolves.toMatchObject({ ok: true });
  });

  it("is allowed exactly 2 hours before and not a second later, for both changes", async () => {
    const booking = await book();
    const late = new Date("2027-01-05T13:00:01Z");
    expect(await cancelBooking(cancel(booking.manageToken), deps(late))).toEqual({
      ok: false,
      reason: "too_late",
    });
    expect(await rescheduleBooking(move(booking.manageToken), deps(late))).toEqual({
      ok: false,
      reason: "too_late",
    });
    const onTime = new Date("2027-01-05T13:00:00Z");
    expect(await cancelBooking(cancel(booking.manageToken), deps(onTime))).toEqual({ ok: true });
  });

  it("knows nothing about an unknown or badly formed token", async () => {
    expect(await cancelBooking(cancel("A".repeat(43)), deps())).toEqual({ ok: false, reason: "not_found" });
    expect(await cancelBooking(cancel("short"), deps())).toEqual({ ok: false, reason: "invalid_input" });
  });
});

describe("getManagedBooking", () => {
  const state = async (token: string, now = NOW) => (await getManagedBooking(app.db, token, now))?.state;

  it("says what can still be done, up to the cut-off and after it", async () => {
    const { manageToken } = await book();
    expect(await state(manageToken, new Date("2027-01-05T13:00:00Z"))).toBe("open");
    expect(await state(manageToken, new Date("2027-01-05T13:00:01Z"))).toBe("closed");
    expect(await state(manageToken, new Date(AT_10))).toBe("past");
  });

  it("allows only cancelling once the service is gone, and reports a cancel", async () => {
    const { manageToken } = await book();
    await owner.update(services).set({ active: false });
    expect(await state(manageToken)).toBe("cancel_only");
    await cancelBooking({ token: manageToken, currentStartsAt: AT_10, currentBarberId: ana }, deps());
    expect(await state(manageToken)).toBe("cancelled");
  });

  it("finds nothing for another token", async () => {
    await book();
    expect(await getManagedBooking(app.db, "a".repeat(43), NOW)).toBeUndefined();
  });
});

describe("a change that is too old or too late by the time it runs", () => {
  it("sees that the barber changed, though the time did not", async () => {
    const booking = await book();
    await rescheduleBooking(move(booking.manageToken, { barberId: ben, startsAt: AT_10 }), deps());
    const stale = { token: booking.manageToken, currentStartsAt: AT_10, currentBarberId: ana };
    const changed = { ok: false, reason: "changed" };
    expect(await cancelBooking(stale, deps())).toEqual(changed);
    expect(await rescheduleBooking(move(booking.manageToken), deps())).toEqual(changed);
  });

  it("reads the clock again once the rows are locked", async () => {
    const booking = await book();
    // Just in time when the request starts, a second late when the lock is held.
    let reads = 0;
    const clock = () => new Date(reads++ === 0 ? "2027-01-05T12:59:59Z" : "2027-01-05T13:00:01Z");
    const result = await rescheduleBooking(move(booking.manageToken), { db: app.db, now: clock });
    expect(result).toEqual({ ok: false, reason: "too_late" });
    expect(await appointment(booking.appointmentId)).toMatchObject({ startsAt: new Date(AT_10) });
  });
});

describe("reminders and a moved booking", () => {
  // The day before the booking.
  const morning = new Date("2027-01-04T12:00:00Z");
  const reminder = async () => (await emailRows()).find((e) => e.kind === "reminder")!;

  it("keeps the reminder when only the barber changes", async () => {
    const booking = await book();
    await queueReminders(app.db, morning);
    await rescheduleBooking(move(booking.manageToken, { barberId: ben, startsAt: AT_10 }), deps());
    expect((await reminder()).status).toBe("pending");
  });

  it("queues a skipped reminder again when the booking moves back", async () => {
    const booking = await book();
    await queueReminders(app.db, morning);
    await rescheduleBooking(move(booking.manageToken), deps());
    expect((await reminder()).status).toBe("skipped");
    await rescheduleBooking(move(booking.manageToken, { currentStartsAt: AT_11, startsAt: AT_10 }), deps());
    await queueReminders(app.db, morning);
    const rows = (await emailRows()).filter((e) => e.kind === "reminder" && e.startsAt.getTime() === Date.parse(AT_10));
    expect(rows).toMatchObject([{ status: "pending" }]);
  });
});
