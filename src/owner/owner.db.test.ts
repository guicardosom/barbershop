// Owner management against a real Postgres, as the app's limited role. Runs
// against the local test database only.
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createBarberAccount } from "../auth/accounts";
import { cancelBooking } from "../booking/change-booking";
import { createBooking } from "../booking/create-booking";
import { getManagedBooking } from "../booking/managed-booking";
import { listSlots } from "../booking/slots";
import type { StaffActor } from "../booking/time-off";
import {
  appointments,
  barberServices,
  barbers,
  customers,
  emails,
  services,
  user,
  workingHours,
} from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { deliverPending, type DeliverDeps } from "../email/deliver";
import type { OutgoingEmail } from "../email/resend";
import {
  createBarber,
  deleteBarberLogin,
  getBarber, hasVisitsAhead,
  listBarbers,
  renameBarber,
  setBarberActive,
  setBarberHours,
  setBarberServices,
  type BarberChangeResult,
} from "./barbers";
import { anonymizeCustomer, DELETED_NAME, findCustomer } from "./customers";
import { createService, listServices, setServiceActive, updateService } from "./services";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const secret = randomBytes(32);
// Monday 2027-01-04, 07:00 in Toronto. The bookings are on Tuesday the 5th.
const NOW = new Date("2027-01-04T12:00:00Z");
const TUESDAY = "2027-01-05";
const AT_10 = "2027-01-05T15:00:00Z";
const AT_15 = "2027-01-05T20:00:00Z";

const boss: StaffActor = { userId: "boss", name: "Boss", email: "boss@example.com", role: "owner", barberId: null };
const barberActor: StaffActor = { ...boss, userId: "ana", role: "barber" };

let haircut: string;
let ana: string;
let ben: string;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_owner");
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
  await owner.insert(user).values({ id: "boss", name: "Boss", email: "boss@example.com", role: "owner" });
  const [service] = await owner
    .insert(services)
    .values({ name: "Haircut", durationMinutes: 30, priceCents: 3500, sortOrder: 1 })
    .returning();
  const rows = await owner.insert(barbers).values([{ name: "Ana" }, { name: "Ben" }]).returning();
  haircut = service.id;
  [ana, ben] = rows.map((r) => r.id);
  for (const barberId of [ana, ben]) {
    await owner.insert(barberServices).values({ barberId, serviceId: haircut });
    await owner.insert(workingHours).values({ barberId, weekday: 2, startTime: "09:00", endTime: "17:00" });
  }
});

function deps(now = NOW) {
  const queued: string[] = [];
  return { db: app.db, now: () => now, onEmailQueued: (id: string) => queued.push(id), queued };
}

async function book(startsAt = AT_15, barberId = ana, email = "sam@example.com") {
  const result = await createBooking(
    { serviceId: haircut, barberId, startsAt, submissionId: randomUUID(), name: "Sam", email },
    { db: app.db, now: () => NOW, secret },
  );
  if (!result.ok) throw new Error(result.reason);
  return result;
}

const emailRows = () => owner.select().from(emails).orderBy(asc(emails.createdAt), asc(emails.id));
const offers = async () => (await emailRows()).filter((e) => e.kind === "barber_unavailable");

async function send() {
  const sent: OutgoingEmail[] = [];
  const value: DeliverDeps = {
    db: app.db,
    now: () => NOW,
    secret,
    baseUrl: "https://shop.example",
    send: async (email) => {
      sent.push(email);
      return { kind: "sent" };
    },
  };
  await deliverPending(value);
  return sent;
}

const needsBarber = async (token: string) => (await getManagedBooking(app.db, token, NOW))!.barberUnavailable;

/** Submits as the screen would: first with nothing seen, then with the list. */
async function confirmed(change: (seen: string[]) => Promise<BarberChangeResult>) {
  const first = await change([]);
  if (first.ok || first.reason !== "confirm") throw new Error("expected a list to confirm");
  expect(await change(first.affected.map((a) => a.id))).toMatchObject({ ok: true });
  return first.affected;
}

const morningOnly = [{ weekday: 2, start: "09:00", end: "12:00" }];

describe("a change that leaves a booking without its barber", () => {
  const causes: [string, (seen: string[]) => Promise<BarberChangeResult>][] = [
    ["deactivating", (seen) => setBarberActive({ barberId: ana, active: false, seen }, boss, deps())],
    ["dropping the service", (seen) => setBarberServices({ barberId: ana, serviceIds: [], seen }, boss, deps())],
    ["shortening the day", (seen) => setBarberHours({ barberId: ana, hours: morningOnly, seen }, boss, deps())],
  ];

  it.each(causes)("%s is shown first, then offers another barber", async (_, change) => {
    const booking = await book();
    const first = await change([]);
    expect(first).toMatchObject({ ok: false, reason: "confirm", affected: [{ replacement: { name: "Ben" } }] });
    // Nothing was saved.
    expect(await needsBarber(booking.manageToken)).toBe(false);
    expect(await offers()).toHaveLength(0);
    expect(await getBarber(app.db, ana)).toMatchObject({ active: true, serviceIds: [haircut], hours: [{ end: "17:00" }] });

    expect(await change([booking.appointmentId])).toMatchObject({ ok: true });
    expect(await needsBarber(booking.manageToken)).toBe(true);
    expect(await offers()).toMatchObject([{ appointmentId: booking.appointmentId, previousBarberId: ana, proposedBarberId: ben }]);
    expect((await send()).map((e) => e.subject)).toContain("Your barber is not available: Ben is free at the same time");

    // A double tap saves and queues nothing more.
    expect(await change([booking.appointmentId])).toMatchObject({ ok: true });
    expect(await offers()).toHaveLength(1);
  });

  it("refuses a booking that waited while the service was being taken off the barber", async () => {
    const change = await pool.connect();
    try {
      await change.query("BEGIN");
      await change.query("SELECT 1 FROM barbers WHERE id = $1 FOR UPDATE", [ana]);
      await change.query("DELETE FROM barber_services WHERE barber_id = $1", [ana]);
      const booking = createBooking(
        { serviceId: haircut, barberId: ana, startsAt: AT_15, submissionId: randomUUID(), name: "Sam", email: "sam@example.com" },
        { db: app.db, now: () => NOW, secret },
      );
      // Until it waits for the barber's row.
      await expect
        .poll(async () => (await pool.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'")).rowCount)
        .toBeGreaterThan(0);
      await change.query("COMMIT");
      expect((await booking).ok).toBe(false);
    } finally {
      change.release();
    }
  });

  it("replaces an unsent offer instead of adding a second one", async () => {
    await book();
    await confirmed((seen) => setBarberActive({ barberId: ana, active: false, seen }, boss, deps()));
    await setBarberActive({ barberId: ana, active: true }, boss, deps());
    await confirmed((seen) => setBarberActive({ barberId: ana, active: false, seen }, boss, deps()));
    expect((await offers()).map((e) => e.status)).toEqual(["skipped", "pending"]);
  });

  it("offers nobody for a service that can no longer be moved online", async () => {
    await book();
    await setServiceActive({ serviceId: haircut, active: false }, boss, deps());
    const affected = await confirmed((seen) => setBarberActive({ barberId: ana, active: false, seen }, boss, deps()));
    expect(affected).toMatchObject([{ replacement: null, cancelOnly: true }]);
    const email = (await send()).find((e) => e.subject.startsWith("Your barber"))!;
    expect(email.subject).toBe("Your barber is not available");
    expect(email.text).not.toContain("Ben");
  });

  it("reads an appointment that the clocks going back ends before it starts, by local time", async () => {
    const booking = await book();
    // 1:45 to 1:15 in Toronto, the night the clocks go back.
    await pool.query("UPDATE appointments SET starts_at = $1, ends_at = $2 WHERE id = $3", [
      "2027-11-07T05:45:00Z",
      "2027-11-07T06:15:00Z",
      booking.appointmentId,
    ]);
    expect(await needsBarber(booking.manageToken)).toBe(true);
  });

  it("counts a walk-in as a visit still ahead, though nobody can be emailed", async () => {
    expect(await hasVisitsAhead(app.db, ana, NOW)).toBe(false);
    const booking = await book();
    await pool.query(
      "UPDATE appointments SET source = 'walk_in', customer_id = NULL, manage_token_hash = NULL WHERE id = $1",
      [booking.appointmentId],
    );
    expect(await hasVisitsAhead(app.db, ana, NOW)).toBe(true);
  });

  it("keeps the hours when a day has more periods than the form can show", async () => {
    await pool.query("DELETE FROM working_hours WHERE barber_id = $1", [ana]);
    for (const [from, to] of [["09:00", "10:00"], ["10:30", "12:00"], ["13:00", "17:00"]]) {
      await owner.insert(workingHours).values({ barberId: ana, weekday: 2, startTime: from, endTime: to });
    }
    const result = await setBarberHours({ barberId: ana, hours: morningOnly, seen: [] }, boss, deps());
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect((await getBarber(app.db, ana))!.hours).toHaveLength(3);
  });

  it("saves nothing when the list has grown since it was shown", async () => {
    const first = await book(AT_15);
    await book(AT_10);
    const result = await setBarberActive({ barberId: ana, active: false, seen: [first.appointmentId] }, boss, deps());
    expect(result).toMatchObject({ ok: false, reason: "confirm" });
    expect((await getBarber(app.db, ana))!.active).toBe(true);
    expect(await offers()).toHaveLength(0);
  });

  it("flags only booked online visits that have not started and no longer fit", async () => {
    const early = await book(AT_10);
    const cancelled = await book(AT_15);
    await cancelBooking(
      { token: cancelled.manageToken, currentStartsAt: AT_15, currentBarberId: ana },
      { db: app.db, now: () => NOW },
    );
    await owner.insert(appointments).values([
      { barberId: ana, serviceId: haircut, source: "walk_in", startsAt: new Date("2027-01-05T21:00:00Z"), endsAt: new Date("2027-01-05T21:30:00Z"), priceCents: 3500 },
    ]);
    expect(await setBarberHours({ barberId: ana, hours: morningOnly }, boss, deps())).toMatchObject({ ok: true });
    expect(await needsBarber(early.manageToken)).toBe(false);
    expect(await offers()).toHaveLength(0);
  });

  it("counts rows that touch as one period, also in a daylight saving week", async () => {
    // Tuesday 2027-03-16 10:45 to 11:15, after the clocks went forward.
    const startsAt = "2027-03-16T14:45:00Z";
    const now = new Date("2027-03-12T12:00:00Z");
    const result = await createBooking(
      { serviceId: haircut, barberId: ana, startsAt, submissionId: randomUUID(), name: "Sam", email: "sam@example.com" },
      { db: app.db, now: () => now, secret },
    );
    if (!result.ok) throw new Error(result.reason);
    const touching = [
      { weekday: 2, start: "09:00", end: "11:00" },
      { weekday: 2, start: "11:00", end: "11:15" },
    ];
    expect(await setBarberHours({ barberId: ana, hours: touching }, boss, deps(now))).toMatchObject({ ok: true });
    expect((await getManagedBooking(app.db, result.manageToken, now))!.barberUnavailable).toBe(false);
  });

  it("does not send the offer once the change is undone", async () => {
    await book();
    await confirmed((seen) => setBarberActive({ barberId: ana, active: false, seen }, boss, deps()));
    expect(await setBarberActive({ barberId: ana, active: true }, boss, deps())).toMatchObject({ ok: true });
    expect((await send()).map((e) => e.subject).join()).not.toContain("not available");
    expect(await offers()).toMatchObject([{ status: "skipped" }]);
  });

  it("is either listed or refused when a booking lands at the same moment", async () => {
    const [change, booking] = await Promise.all([
      setBarberActive({ barberId: ana, active: false }, boss, deps()),
      createBooking(
        { serviceId: haircut, barberId: ana, startsAt: AT_15, submissionId: randomUUID(), name: "Sam", email: "sam@example.com" },
        { db: app.db, now: () => NOW, secret },
      ),
    ]);
    if (change.ok) expect(booking.ok).toBe(false);
    else expect(change).toMatchObject({ reason: "confirm", affected: [{ customerName: "Sam" }] });
  });

  it("also covers deleting the barber's login", async () => {
    const account = await createBarberAccount(app.db, { barberId: ana, email: "ana@example.com" });
    if (account.status !== "created") throw new Error(account.status);
    const booking = await book();
    const d = deps();

    const first = await deleteBarberLogin({ userId: account.userId }, boss, d);
    expect(first).toMatchObject({ ok: false, reason: "confirm" });
    expect((await getBarber(app.db, ana))!.active).toBe(true);
    expect(d.queued).toHaveLength(0);

    const result = await deleteBarberLogin({ userId: account.userId, seen: [booking.appointmentId] }, boss, d);
    expect(result).toMatchObject({ status: "deleted", upcoming: [{ id: booking.appointmentId }] });
    expect(d.queued).toHaveLength(1);
    expect(await needsBarber(booking.manageToken)).toBe(true);
  });
});

describe("services", () => {
  it("adds one last, refuses a name twice and leaves bookings as they were", async () => {
    const booking = await book();
    const added = await createService({ name: "Shave", durationMinutes: 20, priceCents: 1800 }, boss, deps());
    expect(added).toMatchObject({ ok: true });
    expect(await createService({ name: "shave", durationMinutes: 20, priceCents: 1800 }, boss, deps())).toEqual({
      ok: false,
      reason: "duplicate_name",
    });
    await updateService({ serviceId: haircut, name: "Cut", durationMinutes: 45, priceCents: 4000 }, boss, deps());
    expect((await listServices(app.db, NOW)).map((s) => [s.name, s.upcoming])).toEqual([["Cut", 1], ["Shave", 0]]);
    const [saved] = await owner.select().from(appointments).where(eq(appointments.id, booking.appointmentId));
    expect(saved.priceCents).toBe(3500);
    expect(saved.endsAt.getTime() - saved.startsAt.getTime()).toBe(30 * 60_000);
  });

  it("deactivating one emails nobody and closes its slots", async () => {
    const booking = await book();
    expect(await setServiceActive({ serviceId: haircut, active: false }, boss, deps())).toEqual({ ok: true });
    expect(await offers()).toHaveLength(0);
    expect((await getManagedBooking(app.db, booking.manageToken, NOW))!.state).toBe("cancel_only");
    expect(await listSlots({ serviceId: haircut, barberId: ana, date: TUESDAY }, { db: app.db, now: () => NOW })).toMatchObject({ ok: false });
  });
});

describe("barbers", () => {
  it("lists active ones first, then by name", async () => {
    await setBarberActive({ barberId: ana, active: false }, boss, deps());
    await createBarber({ name: "Cam" }, boss, deps());
    expect((await listBarbers(app.db)).map((b) => b.name)).toEqual(["Ben", "Cam", "Ana"]);
  });

  it("adds one with nothing to book, and renames", async () => {
    const added = await createBarber({ name: "Cam" }, boss, deps());
    if (!added.ok) throw new Error(added.reason);
    expect(await getBarber(app.db, added.id)).toMatchObject({ active: true, serviceIds: [], hours: [] });
    expect(await renameBarber({ barberId: added.id, name: "ben" }, boss, deps())).toEqual({
      ok: false,
      reason: "duplicate_name",
    });
    expect(await renameBarber({ barberId: added.id, name: "Cameron" }, boss, deps())).toMatchObject({ ok: true });
  });

  it("refuses a barber on every write", async () => {
    const calls = [
      createService({ name: "Shave", durationMinutes: 20, priceCents: 1800 }, barberActor, deps()),
      updateService({ serviceId: haircut, name: "Cut", durationMinutes: 30, priceCents: 1 }, barberActor, deps()),
      setServiceActive({ serviceId: haircut, active: false }, barberActor, deps()),
      createBarber({ name: "Cam" }, barberActor, deps()),
      renameBarber({ barberId: ana, name: "Cam" }, barberActor, deps()),
      setBarberActive({ barberId: ana, active: false }, barberActor, deps()),
      setBarberServices({ barberId: ana, serviceIds: [] }, barberActor, deps()),
      setBarberHours({ barberId: ana, hours: [] }, barberActor, deps()),
      deleteBarberLogin({ userId: "boss" }, barberActor, deps()),
      findCustomer({ email: "sam@example.com" }, barberActor, deps()),
      anonymizeCustomer({ email: "sam@example.com" }, barberActor, deps()),
    ];
    for (const result of await Promise.all(calls)) expect(result).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("deleting a customer's details", () => {
  const after = new Date("2027-01-06T12:00:00Z");

  it("waits while a visit is still to come", async () => {
    await book();
    expect(await anonymizeCustomer({ email: "sam@example.com" }, boss, deps())).toEqual({ ok: false, reason: "upcoming" });
    expect(await owner.select().from(customers)).toMatchObject([{ name: "Sam" }]);
  });

  it("empties every row with that email and keeps the visits", async () => {
    await book(AT_10, ana, "Sam@Example.com");
    await book(AT_15, ben);
    await book(AT_10, ben, "other@example.com");
    const d = deps(after);
    const found = await findCustomer({ email: "SAM@example.com" }, boss, d);
    if (!found.ok || !found.match) throw new Error("not found");
    expect(found.match).toMatchObject({ names: ["Sam"], upcoming: false });
    expect(found.match.visits).toHaveLength(2);

    const stale = await anonymizeCustomer({ email: "sam@example.com", seen: found.match.customerIds.slice(1) }, boss, d);
    expect(stale).toMatchObject({ ok: false, reason: "confirm" });
    expect(await anonymizeCustomer({ email: "sam@example.com", seen: found.match.customerIds }, boss, d)).toEqual({ ok: true });

    const rows = await owner.select().from(customers).orderBy(asc(customers.email));
    expect(rows.map((r) => [r.name, r.email, r.phone])).toEqual([
      [DELETED_NAME, "", null],
      [DELETED_NAME, "", null],
      ["Sam", "other@example.com", null],
    ]);
    expect(await owner.select().from(appointments)).toHaveLength(3);
    const mine = found.match.visits.map((v) => v.id);
    expect((await emailRows()).filter((e) => mine.includes(e.appointmentId!)).map((e) => e.status)).toEqual(["skipped", "skipped"]);
  });
});

describe("the seed", () => {
  it("run again, keeps what the owner changed", async () => {
    await truncateAll(pool);
    const url = new URL(process.env.TEST_DATABASE_URL!);
    const seed = () =>
      execFileSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "src/db/seed.ts"], {
        env: { ...process.env, DATABASE_URL: url.toString() },
        stdio: "pipe",
      });
    seed();
    const [marco] = await owner.select().from(barbers).where(eq(barbers.name, "Marco"));
    await owner.update(services).set({ priceCents: 1 });
    await owner.delete(workingHours).where(eq(workingHours.barberId, marco.id));
    await owner.delete(barberServices).where(eq(barberServices.barberId, marco.id));
    seed();
    expect((await owner.select().from(services)).map((s) => s.priceCents)).toEqual([1, 1, 1, 1]);
    expect(await getBarber(app.db, marco.id)).toMatchObject({ serviceIds: [], hours: [] });
  });
});
