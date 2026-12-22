import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getManageTokenSecret, manageToken, manageTokenHash, submissionHash } from "./manage-token";

const secret = randomBytes(32);
const id = "4f1c2b9e-8d7a-4c3b-9a1e-0f2d3c4b5a69";

describe("manageToken", () => {
  it("is the same for the same id, and differs between ids and secrets", () => {
    expect(manageToken(id, secret)).toBe(manageToken(id, secret));
    expect(manageToken(id, secret)).not.toBe(
      manageToken("0b7e6a4c-1d2e-4f3a-8b9c-5d6e7f8a9b0c", secret),
    );
    expect(manageToken(id, secret)).not.toBe(manageToken(id, randomBytes(32)));
  });

  it("is base64url, safe for a link", () => {
    expect(manageToken(id, secret)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("refuses a short secret", () => {
    expect(() => manageToken(id, randomBytes(16))).toThrow(/at least 32 bytes/);
  });
});

describe("manageTokenHash", () => {
  it("matches the database format (64 lowercase hex)", () => {
    expect(manageTokenHash(manageToken(id, secret))).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("submissionHash", () => {
  it("is 64 hex, ignores letter case, and differs from the id", () => {
    expect(submissionHash(id)).toMatch(/^[0-9a-f]{64}$/);
    expect(submissionHash(id.toUpperCase())).toBe(submissionHash(id));
    expect(submissionHash(id)).not.toContain(id.replaceAll("-", ""));
  });
});

describe("getManageTokenSecret", () => {
  it("decodes a base64url secret of 32 bytes", () => {
    const value = secret.toString("base64url");
    expect(getManageTokenSecret({ MANAGE_TOKEN_SECRET: value }).equals(secret)).toBe(true);
  });

  it.each([
    ["missing", { MANAGE_TOKEN_SECRET: undefined }, /not set/],
    ["not base64url", { MANAGE_TOKEN_SECRET: "not/base64+=" }, /base64url/],
    ["too short", { MANAGE_TOKEN_SECRET: randomBytes(31).toString("base64url") }, /at least 32/],
  ] as [string, { MANAGE_TOKEN_SECRET?: string }, RegExp][])(
    "refuses a secret that is %s, without showing it",
    (_, env, message) => {
      let error: unknown;
      try {
        getManageTokenSecret(env);
      } catch (caught) {
        error = caught;
      }
      expect(String(error)).toMatch(message);
      if (env.MANAGE_TOKEN_SECRET) expect(String(error)).not.toContain(env.MANAGE_TOKEN_SECRET);
    },
  );
});
