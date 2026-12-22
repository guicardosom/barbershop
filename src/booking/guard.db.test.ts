// The checks before a booking: the rate limit, then the Turnstile token.
// Runs against the local test database only (see docs/testing.md).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimits } from "../db/schema";
import { createAppLoginDb, createTestDb, resetAndMigrate, truncateAll } from "../db/test-db";
import { guardBooking } from "./guard";

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;

const SECRET = Buffer.alloc(32, 9).toString("base64url");
const env = {
  VERCEL: "1",
  RATE_LIMIT_SECRET: SECRET,
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};
const NOW = new Date("2027-01-05T15:00:00Z");
const from = (ip: string) => new Headers({ "x-forwarded-for": ip });
const ok = () => vi.fn().mockResolvedValue(Response.json({ success: true }));

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_guard");
});
afterAll(async () => {
  await app.close();
  await pool.end();
});
beforeEach(() => truncateAll(pool));

const guard = (ip: string, token: unknown, fetchMock = ok(), extraEnv = {}) =>
  guardBooking(
    { turnstileToken: token },
    { db: app.db, now: NOW, headers: from(ip), env: { ...env, ...extraEnv }, fetch: fetchMock },
  );

describe("guardBooking", () => {
  it("passes a client with a good token", async () => {
    expect(await guard("203.0.113.9", "XXXX.DUMMY.TOKEN.XXXX")).toEqual({ ok: true });
  });

  it("refuses the 6th attempt from one address and still lets another address in", async () => {
    for (let i = 0; i < 5; i++) await guard("203.0.113.9", "t");
    expect(await guard("203.0.113.9", "t")).toEqual({ ok: false, reason: "rate_limited", retryAfterSeconds: expect.any(Number) });
    expect(await guard("203.0.113.10", "t")).toEqual({ ok: true });
  });

  it("does not ask Cloudflare once the limit is hit", async () => {
    for (let i = 0; i < 5; i++) await guard("203.0.113.9", "t");
    const fetchMock = ok();
    await guard("203.0.113.9", "t", fetchMock);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says the bot check failed for a missing or refused token", async () => {
    expect(await guard("203.0.113.9", undefined)).toEqual({ ok: false, reason: "bot_check_failed" });
    const refused = vi.fn().mockResolvedValue(
      Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }),
    );
    expect(await guard("203.0.113.9", "used", refused)).toEqual({ ok: false, reason: "bot_check_failed" });
  });

  it("fails closed with an error when Cloudflare is down", async () => {
    const down = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await guard("203.0.113.9", "t", down)).toEqual({ ok: false, reason: "error" });
  });

  it("fails closed in production with a Cloudflare test secret", async () => {
    const fetchMock = ok();
    const result = await guard("203.0.113.9", "XXXX.DUMMY.TOKEN.XXXX", fetchMock, { VERCEL_ENV: "production" });
    expect(result).toEqual({ ok: false, reason: "error" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses to run without the rate limit secret", async () => {
    await expect(guard("203.0.113.9", "t", ok(), { RATE_LIMIT_SECRET: "" })).rejects.toThrow(
      "RATE_LIMIT_SECRET is not set.",
    );
  });

  it("stores a keyed hash, never the address", async () => {
    await guard("203.0.113.9", "t");
    const rows = await owner.select().from(rateLimits);
    expect(rows).toHaveLength(1);
    expect(rows[0].keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain("203.0.113");
  });
});
