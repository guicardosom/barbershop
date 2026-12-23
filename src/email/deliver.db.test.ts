// The email queue against a real Postgres, as the app's limited role. Resend is
// a function here: nothing is sent. Runs against the local test database only.
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createBooking } from "../booking/create-booking";
import { appointments, barberServices, barbers, emails, services, workingHours } from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { deliverEmail, deliverPending, MAX_ATTEMPTS, type DeliverDeps } from "./deliver";
import { queueReminders } from "./queue";
import type { OutgoingEmail, SendOutcome } from "./resend";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const secret = randomBytes(32);
// Monday 2027-01-04, 07:00 in Toronto. The bookings are on Tuesday the 5th.
const NOW = new Date("2027-01-04T12:00:00Z");
const SLOT = "2027-01-05T15:00:00Z";

let serviceId: string;
let barberId: string;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_email");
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
  const [barber] = await owner.insert(barbers).values({ name: "Ana" }).returning();
  serviceId = service.id;
  barberId = barber.id;
  await owner.insert(barberServices).values({ barberId, serviceId });
  await owner.insert(workingHours).values({ barberId, weekday: 2, startTime: "09:00", endTime: "17:00" });
});

async function book(startsAt = SLOT) {
  let emailId = "";
  const result = await createBooking(
    {
      serviceId,
      barberId,
      startsAt,
      submissionId: randomUUID(),
      name: "Sam Rivera",
      email: "sam@example.com",
    },
    { db: app.db, now: () => NOW, secret, onEmailQueued: (id) => (emailId = id) },
  );
  if (!result.ok) throw new Error(result.reason);
  return { ...result, emailId };
}

function deps(outcome: SendOutcome = { kind: "sent" }, now = NOW) {
  const sent: OutgoingEmail[] = [];
  const value: DeliverDeps = {
    db: app.db,
    now: () => now,
    secret,
    baseUrl: "https://shop.example",
    send: async (email) => {
      sent.push(email);
      return outcome;
    },
  };
  return { ...value, sent };
}

async function row(id: string) {
  const [found] = await owner.select().from(emails).where(eq(emails.id, id));
  return found;
}

describe("the email queue", () => {
  it("queues a confirmation with the booking, and sends it with the manage link", async () => {
    const booking = await book();
    expect(await row(booking.emailId)).toMatchObject({ kind: "confirmation", status: "pending" });

    const d = deps();
    expect(await deliverEmail(booking.emailId, d)).toBe("sent");
    expect(d.sent).toHaveLength(1);
    expect(d.sent[0]).toMatchObject({ to: "sam@example.com", idempotencyKey: `email/${booking.emailId}` });
    expect(d.sent[0].text).toContain(`https://shop.example/book/manage/${booking.manageToken}`);
    expect(d.sent[0].text).not.toContain("Sam Rivera");
    expect(await row(booking.emailId)).toMatchObject({ status: "sent", attempts: 1 });
  });

  it("sends once when two senders try together", async () => {
    const { emailId } = await book();
    const d = deps();
    const results = await Promise.all([deliverEmail(emailId, d), deliverEmail(emailId, d)]);
    expect(results.sort()).toEqual(["not_claimed", "sent"]);
    expect(d.sent).toHaveLength(1);
  });

  it("keeps the booking and retries after a failure", async () => {
    const { emailId, appointmentId } = await book();
    expect(await deliverEmail(emailId, deps({ kind: "retry", code: "network" }))).toBe("pending");
    expect(await row(emailId)).toMatchObject({ status: "pending", attempts: 1, lastError: "network" });
    const [kept] = await owner.select().from(appointments).where(eq(appointments.id, appointmentId));
    expect(kept.status).toBe("booked");

    expect(await deliverPending(deps())).toMatchObject({ sent: 1 });
    expect(await row(emailId)).toMatchObject({ status: "sent", attempts: 2, lastError: null });
  });

  it(`gives up after ${MAX_ATTEMPTS} attempts`, async () => {
    const { emailId } = await book();
    const d = deps({ kind: "retry", code: "500 application_error" });
    for (let i = 1; i < MAX_ATTEMPTS; i++) expect(await deliverEmail(emailId, d)).toBe("pending");
    expect(await deliverEmail(emailId, d)).toBe("failed");
    expect(await deliverEmail(emailId, d)).toBe("not_claimed");
  });

  it("stops at the quota without using up an attempt", async () => {
    const first = await book();
    const second = await book("2027-01-05T16:00:00Z");
    const d = deps({ kind: "blocked", code: "429 daily_quota_exceeded" });
    expect(await deliverPending(d)).toMatchObject({ blocked: 1 });
    expect(d.sent).toHaveLength(1);
    expect(await row(first.emailId)).toMatchObject({ status: "pending", attempts: 0 });
    expect(await row(second.emailId)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("leaves an email skipped when a change lands while it is being sent", async () => {
    const { emailId } = await book();
    const d = deps();
    d.send = async () => {
      await owner.update(emails).set({ status: "skipped" }).where(eq(emails.id, emailId));
      return { kind: "sent" };
    };
    expect(await deliverEmail(emailId, d)).toBe("sent");
    expect(await row(emailId)).toMatchObject({ status: "skipped", sentAt: NOW });
  });

  it("sends the same email again on a retry, though the cut-off has passed", async () => {
    const { emailId } = await book();
    const first = deps({ kind: "retry", code: "network" });
    await deliverEmail(emailId, first);
    const later = deps({ kind: "sent" }, new Date("2027-01-05T14:00:00Z"));
    await deliverEmail(emailId, later);
    expect(later.sent[0]).toEqual(first.sent[0]);
  });

  it("does not send about an appointment that has started", async () => {
    const { emailId } = await book();
    const d = deps({ kind: "sent" }, new Date(SLOT));
    expect(await deliverEmail(emailId, d)).toBe("skipped");
    expect(d.sent).toHaveLength(0);
  });

  it("queues tomorrow's reminders once", async () => {
    const tomorrow = await book();
    await book("2027-01-12T15:00:00Z"); // a week later: no reminder yet
    expect(await queueReminders(app.db, NOW)).toBe(1);
    expect(await queueReminders(app.db, NOW)).toBe(0);
    const reminders = await owner.select().from(emails).where(eq(emails.kind, "reminder"));
    expect(reminders).toMatchObject([{ appointmentId: tomorrow.appointmentId, status: "pending" }]);
  });

  it("uses the shop's day for reminders, not the UTC day", async () => {
    // 23:00 Monday in Toronto is already Tuesday in UTC. Tomorrow is Tuesday.
    await book();
    expect(await queueReminders(app.db, new Date("2027-01-05T04:00:00Z"))).toBe(1);
  });
});
