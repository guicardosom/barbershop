import { describe, expect, it, vi } from "vitest";
import { usesTestKeyInProduction, verifyTurnstile } from "./turnstile";

// Cloudflare's published test keys (docs: troubleshooting/testing).
const TEST_SECRET_PASS = "1x0000000000000000000000000000000AA";
const TEST_SECRET_FAIL = "2x0000000000000000000000000000000AA";
const TEST_SITE_KEY = "1x00000000000000000000AA";
const REAL_LOOKING_SECRET = "0x4AAAAAAAexampleexampleexampleexample00";

const json = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" }, ...init });

describe("usesTestKeyInProduction", () => {
  it("is true only in production, for a test secret or a test site key", () => {
    for (const secret of [TEST_SECRET_PASS, TEST_SECRET_FAIL, "3x0000000000000000000000000000000AA"]) {
      expect(usesTestKeyInProduction({ VERCEL_ENV: "production", TURNSTILE_SECRET_KEY: secret })).toBe(true);
    }
    expect(
      usesTestKeyInProduction({
        VERCEL_ENV: "production",
        TURNSTILE_SECRET_KEY: REAL_LOOKING_SECRET,
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: TEST_SITE_KEY,
      }),
    ).toBe(true);
    expect(usesTestKeyInProduction({ VERCEL_ENV: "preview", TURNSTILE_SECRET_KEY: TEST_SECRET_PASS })).toBe(false);
    expect(usesTestKeyInProduction({ TURNSTILE_SECRET_KEY: TEST_SECRET_PASS })).toBe(false);
    expect(usesTestKeyInProduction({ VERCEL_ENV: "production", TURNSTILE_SECRET_KEY: REAL_LOOKING_SECRET })).toBe(false);
  });
});

describe("verifyTurnstile", () => {
  const env = { TURNSTILE_SECRET_KEY: TEST_SECRET_PASS };

  it("passes when Cloudflare says success, and sends only the secret and the token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    expect(await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", { env, fetch: fetchMock })).toBe("passed");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init.method).toBe("POST");
    const body = init.body as URLSearchParams;
    expect([...body.keys()].sort()).toEqual(["response", "secret"]);
    expect(body.get("response")).toBe("XXXX.DUMMY.TOKEN.XXXX");
  });

  it("refuses without asking Cloudflare when the token is missing or too long", async () => {
    const fetchMock = vi.fn();
    for (const token of [undefined, null, 42, "", "x".repeat(2049)]) {
      expect(await verifyTurnstile(token, { env, fetch: fetchMock })).toBe("rejected");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a token Cloudflare refuses, including an expired or reused one", async () => {
    for (const code of ["invalid-input-response", "timeout-or-duplicate", "bad-request"]) {
      const fetchMock = vi.fn().mockResolvedValue(json({ success: false, "error-codes": [code] }));
      expect(await verifyTurnstile("t", { env, fetch: fetchMock })).toBe("rejected");
    }
  });

  it("fails closed when Cloudflare cannot be reached or answers badly", async () => {
    const down = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await verifyTurnstile("t", { env, fetch: down })).toBe("unavailable");
    const serverError = vi.fn().mockResolvedValue(new Response("oops", { status: 502 }));
    expect(await verifyTurnstile("t", { env, fetch: serverError })).toBe("unavailable");
    const notJson = vi.fn().mockResolvedValue(new Response("<html>", { status: 200 }));
    expect(await verifyTurnstile("t", { env, fetch: notJson })).toBe("unavailable");
    const odd = vi.fn().mockResolvedValue(json({ nope: 1 }));
    expect(await verifyTurnstile("t", { env, fetch: odd })).toBe("unavailable");
    const internal = vi.fn().mockResolvedValue(json({ success: false, "error-codes": ["internal-error"] }));
    expect(await verifyTurnstile("t", { env, fetch: internal })).toBe("unavailable");
  });

  it("is misconfigured with no secret or a secret Cloudflare does not accept", async () => {
    const fetchMock = vi.fn();
    expect(await verifyTurnstile("t", { env: {}, fetch: fetchMock })).toBe("misconfigured");
    expect(fetchMock).not.toHaveBeenCalled();
    const bad = vi.fn().mockResolvedValue(json({ success: false, "error-codes": ["invalid-input-secret"] }));
    expect(await verifyTurnstile("t", { env, fetch: bad })).toBe("misconfigured");
  });

  it("fails closed in production with a test secret, before asking Cloudflare", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    const outcome = await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", {
      env: { VERCEL_ENV: "production", TURNSTILE_SECRET_KEY: TEST_SECRET_PASS },
      fetch: fetchMock,
    });
    expect(outcome).toBe("misconfigured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows a test secret in preview", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ success: true }));
    const outcome = await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", {
      env: { VERCEL_ENV: "preview", TURNSTILE_SECRET_KEY: TEST_SECRET_PASS },
      fetch: fetchMock,
    });
    expect(outcome).toBe("passed");
  });
});
