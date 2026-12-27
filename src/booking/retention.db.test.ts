// Erasing old details against a real Postgres, as the app's limited role. Runs
// against the local test database only.
import { asc } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appointments, barbers, customers, services } from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { DELETED_NAME, eraseOldDetails } from "./retention";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;
let barberId: string;
let serviceId: string;

const NOW = new Date("2027-03-01T12:00:00Z");
/** A moment this many days (and minutes) before NOW; negative is ahead. */
const ago = (days: number, minutes = 0) => new Date(NOW.getTime() - days * 86_400_000 - minutes * 60_000);

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_retention");
});

beforeEach(async () => {
  await truncateAll(pool);
  [{ id: barberId }] = await owner.insert(barbers).values({ name: "Ana" }).returning();
  [{ id: serviceId }] = await owner
    .insert(services)
    .values({ name: "Haircut", durationMinutes: 30, priceCents: 3500 })
    .returning();
});

afterAll(async () => {
  await app.pool.end();
  await pool.end();
});

type Status = "booked" | "completed" | "cancelled" | "no_show";

async function visit(endsAt: Date, who: { email: string } | { walkIn: string }, status: Status = "completed") {
  let customerId: string | null = null;
  if ("email" in who) {
    [{ id: customerId }] = await owner
      .insert(customers)
      .values({ name: "Sam", email: who.email, phone: "(416) 555-0188" })
      .returning();
  }
  await owner.insert(appointments).values({
    barberId,
    serviceId,
    customerId,
    walkInName: "walkIn" in who ? who.walkIn : null,
    source: "email" in who ? "online" : "walk_in",
    status,
    startsAt: new Date(endsAt.getTime() - 30 * 60_000),
    endsAt,
    priceCents: 3500,
  });
}

const details = async () =>
  (await owner.select().from(customers).orderBy(asc(customers.createdAt), asc(customers.id))).map((c) => [
    c.name,
    c.email,
    c.phone,
  ]);
const walkInNames = async () =>
  (await owner.select().from(appointments).orderBy(asc(appointments.startsAt))).map((a) => a.walkInName);

describe("eraseOldDetails", () => {
  it("erases a visit that ended more than 30 days ago, and not one inside them", async () => {
    await visit(ago(30, 1), { email: "old@example.com" });
    await visit(ago(29, 23 * 60), { email: "recent@example.com" });
    expect(await eraseOldDetails(app.db, NOW)).toEqual({ customers: 1, walkIns: 0 });
    expect(await details()).toEqual([
      [DELETED_NAME, "", null],
      ["Sam", "recent@example.com", "(416) 555-0188"],
    ]);
    expect(await owner.select().from(appointments)).toHaveLength(2);
  });

  it.each(["booked", "cancelled", "no_show"] as const)("erases an old %s visit too", async (status) => {
    await visit(ago(31), { email: "old@example.com" }, status);
    expect(await eraseOldDetails(app.db, NOW)).toEqual({ customers: 1, walkIns: 0 });
  });

  it("keeps a booking that is still to come, cancelled or not", async () => {
    await visit(ago(-3), { email: "soon@example.com" }, "booked");
    await visit(ago(-4), { email: "gone@example.com" }, "cancelled");
    expect(await eraseOldDetails(app.db, NOW)).toEqual({ customers: 0, walkIns: 0 });
  });

  it("removes an old walk-in's name and keeps a recent one", async () => {
    await visit(ago(31), { walkIn: "Lee" });
    await visit(ago(1), { walkIn: "Kim" });
    expect(await eraseOldDetails(app.db, NOW)).toEqual({ customers: 0, walkIns: 1 });
    expect(await walkInNames()).toEqual([null, "Kim"]);
  });

  it("finds nothing to do when run again", async () => {
    await visit(ago(31), { email: "old@example.com" });
    await visit(ago(40), { walkIn: "Lee" });
    await eraseOldDetails(app.db, NOW);
    expect(await eraseOldDetails(app.db, NOW)).toEqual({ customers: 0, walkIns: 0 });
  });
});
