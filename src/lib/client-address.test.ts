import { describe, expect, it } from "vitest";
import { NO_CLIENT_ADDRESS, clientAddress, clientKeyHash, getRateLimitSecret } from "./client-address";

const headers = (forwarded?: string) =>
  new Headers(forwarded ? { "x-forwarded-for": forwarded } : {});
const secret = Buffer.alloc(32, 7);

describe("clientAddress", () => {
  it("reads the first x-forwarded-for value on Vercel", () => {
    expect(clientAddress(headers("203.0.113.9"), { VERCEL: "1" })).toBe("203.0.113.9");
    expect(clientAddress(headers("203.0.113.9, 10.0.0.1"), { VERCEL: "1" })).toBe("203.0.113.9");
  });

  it("ignores a header anyone could have made up when not on Vercel", () => {
    expect(clientAddress(headers("203.0.113.9"), {})).toBe(NO_CLIENT_ADDRESS);
  });

  it("uses one shared key when the header is missing or empty", () => {
    expect(clientAddress(headers(), { VERCEL: "1" })).toBe(NO_CLIENT_ADDRESS);
    expect(clientAddress(headers(" , 10.0.0.1"), { VERCEL: "1" })).toBe(NO_CLIENT_ADDRESS);
  });
});

describe("clientKeyHash", () => {
  it("is a 64 character hex HMAC that does not contain the address", () => {
    const hash = clientKeyHash(secret, "booking", "203.0.113.9");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("203");
  });

  it("differs by scope, address and secret", () => {
    const base = clientKeyHash(secret, "booking", "203.0.113.9");
    expect(clientKeyHash(secret, "slots", "203.0.113.9")).not.toBe(base);
    expect(clientKeyHash(secret, "booking", "203.0.113.10")).not.toBe(base);
    expect(clientKeyHash(Buffer.alloc(32, 8), "booking", "203.0.113.9")).not.toBe(base);
    expect(clientKeyHash(secret, "booking", "203.0.113.9")).toBe(base);
  });

  it("refuses a short secret", () => {
    expect(() => clientKeyHash(Buffer.alloc(8), "booking", "x")).toThrow(/at least 32 bytes/);
  });
});

describe("getRateLimitSecret", () => {
  it("reads a base64url value of at least 32 bytes", () => {
    const value = Buffer.alloc(32, 1).toString("base64url");
    expect(getRateLimitSecret({ RATE_LIMIT_SECRET: value }).length).toBe(32);
  });

  it("refuses missing, malformed and short values without echoing them", () => {
    expect(() => getRateLimitSecret({})).toThrow("RATE_LIMIT_SECRET is not set.");
    expect(() => getRateLimitSecret({ RATE_LIMIT_SECRET: "not base64url!!" })).toThrow(/base64url/);
    const short = Buffer.alloc(8, 1).toString("base64url");
    // It must throw (the assertion counts), and the message must not repeat the value.
    expect.assertions(4);
    try {
      getRateLimitSecret({ RATE_LIMIT_SECRET: short });
    } catch (error) {
      expect(String(error)).toContain("at least 32 bytes");
      expect(String(error)).not.toContain(short);
    }
  });
});
