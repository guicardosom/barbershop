// The staff side of step 7 against a real Postgres, as the app's limited role:
// time off and its approval, what the affected customer can then do, walk-ins,
// marking visits and the day view. Runs against the local test database only.
import { randomBytes, randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  appointments,
  barberServices,
  barbers,
  emails,
  services,
  timeOff,
  user,
  workingHours,
} from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { deliverPending, type DeliverDeps } from "../email/deliver";
import { queueReminders } from "../email/queue";
import type { OutgoingEmail, SendOutcome } from "../email/resend";
import { cancelBooking, movingBooking, rescheduleBooking } from "./change-booking";
import { getConfirmation } from "./confirmation";
import { createBooking } from "./create-booking";
import { getDay } from "./day-view";
import { getManagedBooking } from "./managed-booking";
import { markVisit } from "./mark-visit";
import { reassignBooking } from "./reassign";
import { listSlots } from "./slots";
import {
  approveTimeOff,
  listPendingRequests,
  previewApproval,
  refuseTimeOff,
  removeTimeOff,
  requestTimeOff,
  type StaffActor,
} from "./time-off";
import { addWalkIn, removeWalkIn } from "./walk-in";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const secret = randomBytes(32);
// Monday 2027-01-04, 07:00 in Toronto. The bookings are on Tuesday the 5th.
const NOW = new Date("2027-01-04T12:00:00Z");
const TUESDAY = "2027-01-05";
const AT_10 = "2027-01-05T15:00:00Z";
const AT_11 = "2027-01-05T16:00:00Z";
// Tuesday 09:00, an hour before the 10:00 booking.
const HOUR_BEFORE = new Date("2027-01-05T14:00:00Z");
// Tuesday 10:10, during it.
const DURING = new Date("2027-01-05T15:10:00Z");

let serviceId: string;
let ana: string;
let ben: string;
let cam: string;

const person = { name: "Test", email: "test@example.com" };
const boss: StaffActor = { ...person, userId: "boss", role: "owner", barberId: null };
let anaStaff: StaffActor;
let benStaff: StaffActor;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_staff");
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
    .values({ name: "Haircut", durationMinutes: 30, priceCents: 3500 })
    .returning();
  const rows = await owner
    .insert(barbers)
    .values([{ name: "Ana" }, { name: "Ben" }, { name: "Cam" }])
    .returning();
  serviceId = service.id;
  [ana, ben, cam] = rows.map((r) => r.id);
  for (const barberId of [ana, ben, cam]) {
    await owner.insert(barberServices).values({ barberId, serviceId });
    for (const weekday of [1, 2]) {
      await owner.insert(workingHours).values({ barberId, weekday, startTime: "09:00", endTime: "17:00" });
    }
  }
  anaStaff = { ...person, userId: "ana", role: "barber", barberId: ana };
  benStaff = { ...person, userId: "ben", role: "barber", barberId: ben };
});

function deps(now = NOW) {
  const queued: string[] = [];
  return { db: app.db, now: () => now, onEmailQueued: (id: string) => queued.push(id), queued };
}

function sender(outcome: (email: OutgoingEmail) => SendOutcome = () => ({ kind: "sent" }), now = NOW) {
  const sent: OutgoingEmail[] = [];
  const value: DeliverDeps = {
    db: app.db,
    now: () => now,
    secret,
    baseUrl: "https://shop.example",
    send: async (email) => {
      sent.push(email);
      return outcome(email);
    },
  };
  return { ...value, sent };
}

async function book(startsAt = AT_10, barberId = ana, phone?: string) {
  const result = await createBooking(
    { serviceId, barberId, startsAt, phone, submissionId: randomUUID(), name: "Sam", email: "sam@example.com" },
    { db: app.db, now: () => NOW, secret },
  );
  if (!result.ok) throw new Error(result.reason);
  return result;
}

const allTuesday = { fromDate: TUESDAY, toDate: TUESDAY };

/** Ana asks for Tuesday and the owner approves it, seeing what it affects. */
async function anaAway(d = deps()) {
  const request = await requestTimeOff(allTuesday, anaStaff, d);
  if (!request.ok) throw new Error(request.reason);
  const preview = await previewApproval({ timeOffId: request.id }, boss, d);
  if (!preview.ok) throw new Error(preview.reason);
  const seen = preview.affected.map((a) => a.id);
  expect(await approveTimeOff({ timeOffId: request.id, seen }, boss, d)).toEqual({ ok: true });
  return { id: request.id, affected: preview.affected };
}

async function appointment(id: string) {
  const [found] = await owner.select().from(appointments).where(eq(appointments.id, id));
  return found;
}

const emailRows = () => owner.select().from(emails).orderBy(asc(emails.createdAt), asc(emails.id));

const slotsOfAna = async () => {
  const result = await listSlots({ serviceId, barberId: ana, date: TUESDAY }, { db: app.db, now: () => NOW });
  if (!result.ok) throw new Error(result.reason);
  return result.slots;
};

describe("a time off request", () => {
  it("waits for the owner, closes nothing and is emailed to them", async () => {
    const d = deps();
    const result = await requestTimeOff({ ...allTuesday, note: "Away" }, anaStaff, d);
    expect(result).toMatchObject({ ok: true, status: "pending" });
    expect((await slotsOfAna()).length).toBeGreaterThan(0);
    expect(await listPendingRequests(app.db, NOW)).toMatchObject([{ barberName: "Ana", note: "Away" }]);

    // A double tap saves and emails nothing more.
    await requestTimeOff(allTuesday, anaStaff, d);
    expect(await owner.select().from(timeOff)).toHaveLength(1);
    expect(d.queued).toHaveLength(1);

    const s = sender();
    await deliverPending(s);
    expect(s.sent).toMatchObject([{ to: "boss@example.com", subject: "Time off request: Ana, January 5" }]);
    // The link opens that request.
    const [saved] = await owner.select().from(timeOff);
    expect(s.sent[0].text).toContain(`https://shop.example/staff/time-off/${saved.id}`);
    expect(s.sent[0].text).not.toContain("Away");
  });

  it("is kept when the owner's address is refused, and other emails still go", async () => {
    await requestTimeOff(allTuesday, anaStaff, deps());
    await book(AT_11, ben);
    const s = sender((email) =>
      email.to === "boss@example.com" ? { kind: "failed", code: "403 validation_error" } : { kind: "sent" },
    );
    expect(await deliverPending(s)).toMatchObject({ failed: 1, sent: 1 });
    expect(await owner.select().from(timeOff)).toMatchObject([{ status: "pending" }]);
  });

  it("can be withdrawn, which takes its unsent email with it", async () => {
    const result = await requestTimeOff(allTuesday, anaStaff, deps());
    if (!result.ok) throw new Error(result.reason);
    expect(await removeTimeOff({ timeOffId: result.id }, benStaff, deps())).toMatchObject({ reason: "forbidden" });
    expect(await removeTimeOff({ timeOffId: result.id }, anaStaff, deps())).toEqual({ ok: true });
    expect(await emailRows()).toEqual([]);
  });

  it("can be refused by the owner only", async () => {
    const result = await requestTimeOff(allTuesday, anaStaff, deps());
    if (!result.ok) throw new Error(result.reason);
    const input = { timeOffId: result.id };
    expect(await refuseTimeOff(input, anaStaff, deps())).toMatchObject({ reason: "forbidden" });
    expect(await approveTimeOff({ ...input, seen: [] }, anaStaff, deps())).toMatchObject({ reason: "forbidden" });
    expect(await refuseTimeOff(input, boss, deps())).toEqual({ ok: true });
    expect(await approveTimeOff({ ...input, seen: [] }, boss, deps())).toMatchObject({ reason: "not_pending" });
    // The email about it is now pointless.
    const s = sender();
    expect(await deliverPending(s)).toMatchObject({ skipped: 1 });
  });

  it("refuses another barber, the past and a range that ends first", async () => {
    expect(await requestTimeOff({ ...allTuesday, barberId: ben }, anaStaff, deps())).toMatchObject({
      reason: "forbidden",
    });
    expect(await requestTimeOff({ fromDate: "2027-01-01", toDate: "2027-01-01" }, anaStaff, deps())).toMatchObject({
      reason: "in_past",
    });
    expect(await requestTimeOff({ ...allTuesday, fromTime: "12:00", toTime: "11:00" }, anaStaff, deps())).toMatchObject({
      reason: "ends_before_start",
    });
  });
});

describe("approving time off", () => {
  it("closes the slots, keeps the booking and offers a free barber by email", async () => {
    const booking = await book();
    await book(AT_11, cam); // Cam is busier, so Ben is offered.
    const d = deps();
    const { affected } = await anaAway(d);
    expect(affected).toMatchObject([{ id: booking.appointmentId, replacement: { name: "Ben" } }]);
    expect(await slotsOfAna()).toEqual([]);
    expect(await appointment(booking.appointmentId)).toMatchObject({ status: "booked", barberId: ana });

    const s = sender();
    await deliverPending(s);
    const away = s.sent.find((e) => e.subject === "Your barber is not available: Ben is free at the same time")!;
    expect(away.text).toContain("Ben is free at the same time.");
    expect(away.text).toContain("/book/manage/");
  });

  it("saves nothing until the owner has seen every affected booking", async () => {
    await book();
    const request = await requestTimeOff(allTuesday, anaStaff, deps());
    if (!request.ok) throw new Error(request.reason);
    const later = await book(AT_11);
    const result = await approveTimeOff({ timeOffId: request.id, seen: [] }, boss, deps());
    expect(result).toMatchObject({ ok: false, reason: "confirm" });
    expect(result.ok === false && result.reason === "confirm" && result.affected.map((a) => a.id)).toContain(
      later.appointmentId,
    );
    expect(await owner.select().from(timeOff)).toMatchObject([{ status: "pending" }]);
  });

  it("asks the owner's own entry to be confirmed too, then approves it at once", async () => {
    const booking = await book();
    const entry = { ...allTuesday, barberId: ana };
    expect(await requestTimeOff(entry, boss, deps())).toMatchObject({ ok: false, reason: "confirm" });
    expect(await requestTimeOff({ ...entry, seen: [booking.appointmentId] }, boss, deps())).toMatchObject({
      ok: true,
      status: "approved",
    });
    expect((await emailRows()).map((e) => e.kind)).toContain("barber_unavailable");
  });

  it("says when nobody is free", async () => {
    await book();
    await book(AT_10, ben);
    await book(AT_10, cam);
    const { affected } = await anaAway();
    expect(affected).toMatchObject([{ replacement: null }]);
    const s = sender();
    await deliverPending(s);
    expect(s.sent.map((e) => e.text).join()).toContain("no other barber is free at that time");
  });

  it("never both approves unseen and takes a booking made at the same moment", async () => {
    const request = await requestTimeOff(allTuesday, anaStaff, deps());
    if (!request.ok) throw new Error(request.reason);
    const [approved, booked] = await Promise.all([
      approveTimeOff({ timeOffId: request.id, seen: [] }, boss, deps()),
      createBooking(
        { serviceId, barberId: ana, startsAt: AT_10, submissionId: randomUUID(), name: "Sam", email: "sam@example.com" },
        { db: app.db, now: () => NOW, secret },
      ),
    ]);
    expect(approved.ok && booked.ok).toBe(false);
    expect(approved.ok || booked.ok).toBe(true);
  });

  it("holds reminders back for a booking that needs a new barber", async () => {
    await book();
    await anaAway();
    expect(await queueReminders(app.db, NOW)).toBe(0);
  });

  it("stops offering and emailing once the time off is removed", async () => {
    const booking = await book();
    const { id } = await anaAway();
    expect(await removeTimeOff({ timeOffId: id }, anaStaff, deps())).toMatchObject({ reason: "forbidden" });
    expect(await removeTimeOff({ timeOffId: id }, boss, deps())).toEqual({ ok: true });
    const s = sender();
    await deliverPending(s);
    expect(s.sent.map((e) => e.subject).join()).not.toContain("Your barber is not available");
    expect(await getManagedBooking(app.db, booking.manageToken, NOW)).toMatchObject({ barberUnavailable: false });
  });
});

describe("the customer of a barber who is away", () => {
  const change = (token: string, over: Record<string, unknown> = {}) => ({
    token,
    currentStartsAt: AT_10,
    currentBarberId: ana,
    barberId: ben,
    startsAt: AT_10,
    ...over,
  });

  it("is offered the barber in the email, and accepts inside 2 hours", async () => {
    const booking = await book();
    await anaAway();
    expect(await getManagedBooking(app.db, booking.manageToken, HOUR_BEFORE)).toMatchObject({
      state: "open",
      barberUnavailable: true,
      offer: { id: ben, name: "Ben" },
    });
    expect(await rescheduleBooking(change(booking.manageToken), deps(HOUR_BEFORE))).toMatchObject({ ok: true });
    expect(await getManagedBooking(app.db, booking.manageToken, HOUR_BEFORE)).toMatchObject({
      barberName: "Ben",
      barberUnavailable: false,
      offer: null,
    });
  });

  it("is told on the confirmation page that it can change until it starts", async () => {
    const booking = await book();
    expect(await getConfirmation(app.db, booking.manageToken)).toMatchObject({ barberUnavailable: false });
    await anaAway();
    expect(await getConfirmation(app.db, booking.manageToken)).toMatchObject({ barberUnavailable: true });
  });

  it("can accept any barber at the same time", async () => {
    const booking = await book();
    await anaAway();
    expect(await rescheduleBooking(change(booking.manageToken, { barberId: "any" }), deps())).toMatchObject({
      ok: true,
      moved: { barberId: ben },
    });
  });

  it("keeps its own time in the slot list, even inside the booking window", async () => {
    const booking = await book();
    await anaAway();
    const moving = await movingBooking(app.db, booking.manageToken);
    // A minute later than an hour before, so 10:00 is inside the window.
    const late = new Date(HOUR_BEFORE.getTime() + 60_000);
    const at = async (moved: typeof moving) => {
      const result = await listSlots(
        { serviceId, barberId: ben, date: TUESDAY },
        { db: app.db, now: () => late, moving: moved },
      );
      if (!result.ok) throw new Error(result.reason);
      return result.slots.map((s) => s.toISOString());
    };
    expect(await at(moving)).toContain("2027-01-05T15:00:00.000Z");
    expect(await at({ ...moving!, keepsStartsAt: undefined })).not.toContain("2027-01-05T15:00:00.000Z");
  });

  it("can cancel when the approval commits while the cancel waits for it", async () => {
    const booking = await book();
    let cancelling: ReturnType<typeof cancelBooking>;
    await owner.transaction(async (tx) => {
      await tx.select().from(appointments).where(eq(appointments.id, booking.appointmentId)).for("update");
      await tx
        .insert(timeOff)
        .values({ barberId: ana, startsAt: new Date(AT_10), endsAt: new Date(AT_11), status: "approved" });
      const input = { token: booking.manageToken, currentStartsAt: AT_10, currentBarberId: ana };
      cancelling = cancelBooking(input, deps(HOUR_BEFORE));
      // Commit only once the cancel is waiting for the row.
      await expect
        .poll(async () => {
          const { rows } = await pool.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'");
          return rows.length;
        })
        .toBeGreaterThan(0);
    });
    expect(await cancelling!).toEqual({ ok: true });
  });

  it("is offered someone else if the barber was taken before the email left", async () => {
    await book();
    await anaAway();
    await book(AT_10, ben);
    const s = sender();
    await deliverPending(s);
    const away = s.sent.find((e) => e.subject.startsWith("Your barber is not available"))!;
    expect(away.subject).toContain("Cam is free");
    expect((await emailRows()).find((e) => e.kind === "barber_unavailable")?.proposedBarberId).toBe(cam);
  });

  it("can cancel inside 2 hours, but not once it has started", async () => {
    const booking = await book();
    await anaAway();
    const input = { token: booking.manageToken, currentStartsAt: AT_10, currentBarberId: ana };
    expect(await cancelBooking(input, deps(DURING))).toMatchObject({ reason: "too_late" });
    expect(await cancelBooking(input, deps(HOUR_BEFORE))).toEqual({ ok: true });
  });
});

describe("the owner's move", () => {
  it("gives the booking to a free barber and emails the customer", async () => {
    const booking = await book();
    await book(AT_10, cam);
    await anaAway();
    const input = {
      appointmentId: booking.appointmentId,
      barberId: ben,
      currentStartsAt: AT_10,
      currentBarberId: ana,
    };
    expect(await reassignBooking(input, anaStaff, deps())).toMatchObject({ reason: "forbidden" });
    expect(await reassignBooking({ ...input, barberId: cam }, boss, deps())).toMatchObject({ reason: "taken" });
    expect(await reassignBooking(input, boss, deps(HOUR_BEFORE))).toEqual({ ok: true });
    expect(await appointment(booking.appointmentId)).toMatchObject({ barberId: ben, startsAt: new Date(AT_10) });
    const s = sender();
    await deliverPending(s);
    const moved = s.sent.find((e) => e.subject.startsWith("Your booking has moved"))!;
    expect(moved.text).toContain("Previously: Ana");
    expect(moved.text).not.toContain("That time is free again");
  });

  const move = (appointmentId: string, over: Record<string, unknown> = {}) => ({
    appointmentId,
    barberId: ben,
    currentStartsAt: AT_10,
    currentBarberId: ana,
    ...over,
  });

  it("is only for a booking that needs a new barber", async () => {
    const booking = await book();
    expect(await reassignBooking(move(booking.appointmentId), boss, deps())).toMatchObject({
      reason: "not_needed",
    });
  });

  it("refuses a booking that changed since the screen showed it", async () => {
    const booking = await book(AT_11);
    await anaAway();
    expect(await reassignBooking(move(booking.appointmentId), boss, deps())).toMatchObject({
      reason: "not_needed",
    });
    expect(await appointment(booking.appointmentId)).toMatchObject({ barberId: ana });
  });

  it("refuses a walk-in, which has no customer to tell", async () => {
    await anaAway();
    const walkIn = { barberId: ana, serviceId, time: "10:00", submissionId: randomUUID(), confirmed: true };
    const added = await addWalkIn(walkIn, anaStaff, deps(HOUR_BEFORE));
    if (!added.ok) throw new Error(added.reason);
    expect(await reassignBooking(move(added.id), boss, deps(HOUR_BEFORE))).toMatchObject({
      reason: "not_needed",
    });
  });
});

describe("walk-ins", () => {
  // Monday 07:00: the shop's "today".
  const walkIn = (over: Record<string, unknown> = {}) => ({
    barberId: ana,
    serviceId,
    time: "10:05",
    name: "Lee",
    submissionId: randomUUID(),
    ...over,
  });

  it("is added once for today and blocks online booking", async () => {
    const d = deps(HOUR_BEFORE);
    const input = walkIn();
    const result = await addWalkIn(input, anaStaff, d);
    expect(result).toMatchObject({ ok: true });
    expect(await addWalkIn(input, anaStaff, d)).toEqual(result);
    expect(await owner.select().from(appointments)).toMatchObject([
      { source: "walk_in", walkInName: "Lee", priceCents: 3500, startsAt: new Date("2027-01-05T15:05:00Z") },
    ]);
    expect((await slotsOfAna()).map((s) => s.toISOString())).not.toContain("2027-01-05T15:00:00.000Z");
    expect(await addWalkIn(walkIn({ time: "10:30" }), anaStaff, d)).toEqual({
      ok: false,
      reason: "taken",
      // The walk-in in the way, for the message.
      busy: { startsAt: new Date("2027-01-05T15:05:00Z"), endsAt: new Date("2027-01-05T15:35:00Z") },
    });
  });

  it("says so when a retry has other details, and adds nothing", async () => {
    const input = walkIn();
    await addWalkIn(input, anaStaff, deps(HOUR_BEFORE));
    expect(await addWalkIn({ ...input, time: "11:00" }, anaStaff, deps(HOUR_BEFORE))).toEqual({
      ok: false,
      reason: "already_added",
      saved: { startsAt: new Date("2027-01-05T15:05:00Z"), endsAt: new Date("2027-01-05T15:35:00Z") },
    });
    expect(await owner.select().from(appointments)).toHaveLength(1);
  });

  it("asks first outside working hours or during time off", async () => {
    const late = walkIn({ time: "18:00" });
    expect(await addWalkIn(late, anaStaff, deps())).toEqual({
      ok: false,
      reason: "confirm",
      outsideHours: true,
      timeOff: null,
    });
    expect(await addWalkIn({ ...late, confirmed: true }, anaStaff, deps())).toMatchObject({ ok: true });
  });

  it("refuses another barber's schedule and a hidden barber", async () => {
    expect(await addWalkIn(walkIn(), benStaff, deps())).toEqual({ ok: false, reason: "forbidden" });
    await owner.update(barbers).set({ active: false }).where(eq(barbers.id, ana));
    expect(await addWalkIn(walkIn(), boss, deps())).toEqual({ ok: false, reason: "unavailable" });
  });

  it("can be removed, which frees the time; an online booking cannot", async () => {
    const result = await addWalkIn(walkIn(), anaStaff, deps());
    if (!result.ok) throw new Error(result.reason);
    const input = { appointmentId: result.id };
    expect(await removeWalkIn(input, benStaff, deps())).toEqual({ ok: false, reason: "forbidden" });
    expect(await removeWalkIn(input, anaStaff, deps())).toEqual({ ok: true });
    expect(await appointment(result.id)).toMatchObject({ status: "cancelled" });

    const booking = await book();
    expect(await removeWalkIn({ appointmentId: booking.appointmentId }, boss, deps())).toEqual({
      ok: false,
      reason: "not_walk_in",
    });
  });
});

describe("marking a visit", () => {
  it("waits until it has started, and can be undone", async () => {
    const booking = await book();
    const input = { appointmentId: booking.appointmentId, status: "completed" };
    expect(await markVisit(input, anaStaff, deps())).toEqual({ ok: false, reason: "too_early" });
    expect(await markVisit(input, benStaff, deps(DURING))).toEqual({ ok: false, reason: "forbidden" });
    expect(await markVisit(input, anaStaff, deps(DURING))).toEqual({ ok: true });
    expect(await markVisit({ ...input, status: "booked" }, anaStaff, deps(DURING))).toEqual({ ok: true });
  });

  it("frees a no-show's time, and refuses the undo once it is filled", async () => {
    const booking = await book();
    const input = { appointmentId: booking.appointmentId, status: "no_show" };
    expect(await markVisit(input, anaStaff, deps(DURING))).toEqual({ ok: true });
    const filled = { barberId: ana, serviceId, time: "10:10", submissionId: randomUUID() };
    expect(await addWalkIn(filled, anaStaff, deps(DURING))).toMatchObject({ ok: true });
    expect(await markVisit({ ...input, status: "booked" }, anaStaff, deps(DURING))).toEqual({
      ok: false,
      reason: "time_taken",
    });
  });
});

describe("the day view", () => {
  it("shows a barber their own day only", async () => {
    await book(AT_10, ana, "416 555 0100");
    const day = await getDay({ date: TUESDAY }, anaStaff, deps());
    expect(day).toMatchObject({
      barberName: "Ana",
      today: "2027-01-04",
      appointments: [{ customerName: "Sam", phone: "416 555 0100", email: null, needsNewBarber: false }],
    });
    expect(await getDay({ barberId: ben }, anaStaff, deps())).toBeNull();
    expect(await getDay({}, boss, deps())).toMatchObject({ barberName: "Ana" });
  });

  it("gives the email only to the owner, when a new barber is needed and there is no phone", async () => {
    await book();
    await book(AT_11, ana, "416 555 0100");
    await anaAway();
    const forOwner = await getDay({ barberId: ana, date: TUESDAY }, boss, deps());
    expect(forOwner?.appointments).toMatchObject([
      { needsNewBarber: true, email: "sam@example.com", replacements: [{ name: "Ben" }, { name: "Cam" }] },
      { needsNewBarber: true, email: null },
    ]);
    const forBarber = await getDay({ date: TUESDAY }, anaStaff, deps());
    expect(forBarber?.appointments).toMatchObject([{ email: null, replacements: [] }, { email: null }]);
  });
});

describe("another barber's time off", () => {
  // Regression: the lookup by token has no join, and once lost the table names
  // that tie the time off to the booking's own barber.
  it("leaves the cut-off in place", async () => {
    await anaAway();
    const booking = await book(AT_10, ben);
    const change = { token: booking.manageToken, currentStartsAt: AT_10, currentBarberId: ben };
    expect(await cancelBooking(change, { db: app.db, now: () => HOUR_BEFORE })).toEqual({
      ok: false,
      reason: "too_late",
    });
    expect((await appointment(booking.appointmentId)).status).toBe("booked");
  });
});
