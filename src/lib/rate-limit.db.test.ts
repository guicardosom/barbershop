// Rate limit counters against a real Postgres, through a login in the app's
// limited role: this also proves the grant on rate_limits is enough.
// Runs against the local test database only (see docs/testing.md).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { rateLimits } from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { LIMITS, hitRateLimit } from "./rate-limit";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const KEY = "a".repeat(64);
const OTHER = "b".repeat(64);
const NOW = new Date("2027-01-05T15:03:20Z");

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_limits");
});
afterAll(async () => {
  await app.close();
  await pool.end();
});
beforeEach(() => truncateAll(pool));

async function hits(n: number, keyHash = KEY, scope: keyof typeof LIMITS = "booking", now = NOW) {
  const results = [];
  for (let i = 0; i < n; i++) results.push(await hitRateLimit({ db: app.db, now, scope, keyHash }));
  return results;
}

describe("hitRateLimit", () => {
  it("allows 5 booking attempts in 10 minutes and refuses the 6th", async () => {
    const results = await hits(6);
    expect(results.slice(0, 5).every((r) => r.allowed)).toBe(true);
    const sixth = results[5];
    expect(sixth.allowed).toBe(false);
    // The window is 15:00 to 15:10 and it is 15:03:20, so 400 seconds are left.
    if (!sixth.allowed) expect(sixth.retryAfterSeconds).toBe(400);
  });

  it("allows 60 slot lookups a minute and refuses the 61st", async () => {
    const results = await hits(61, KEY, "slots");
    expect(results.slice(0, 60).every((r) => r.allowed)).toBe(true);
    expect(results[60].allowed).toBe(false);
  });

  it("counts each client and each scope on its own", async () => {
    await hits(5);
    expect((await hits(1, OTHER))[0].allowed).toBe(true);
    expect((await hits(1, KEY, "slots"))[0].allowed).toBe(true);
    expect((await hits(1))[0].allowed).toBe(false);
  });

  it("starts again in the next window", async () => {
    await hits(6);
    const later = new Date(NOW.getTime() + 10 * 60 * 1000);
    expect((await hits(1, KEY, "booking", later))[0].allowed).toBe(true);
  });

  it("counts correctly when attempts arrive at the same moment", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => hitRateLimit({ db: app.db, now: NOW, scope: "booking", keyHash: KEY })),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });

  it("deletes windows older than a day when asked, and keeps newer ones", async () => {
    const old = new Date(NOW.getTime() - 25 * 60 * 60 * 1000);
    const recent = new Date(NOW.getTime() - 2 * 60 * 60 * 1000);
    await hits(1, KEY, "booking", old);
    await hits(1, KEY, "booking", recent);
    await hitRateLimit({ db: app.db, now: NOW, scope: "booking", keyHash: KEY, prune: true });
    const rows = await owner.select().from(rateLimits);
    expect(rows).toHaveLength(2); // the recent window and the current one
    expect(rows.every((row) => row.windowStart > old)).toBe(true);
  });

  it("refuses a key that is not a hash", async () => {
    await expect(
      hitRateLimit({ db: app.db, now: NOW, scope: "booking", keyHash: "203.0.113.9" }),
    ).rejects.toThrow();
  });
});
