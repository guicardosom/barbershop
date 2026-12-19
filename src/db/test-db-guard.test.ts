import { describe, expect, it } from "vitest";
import { assertSafeTestDatabaseUrl } from "./test-db-guard";

describe("assertSafeTestDatabaseUrl", () => {
  it.each([
    "postgresql://test:test@localhost:54329/barbershop_test",
    "postgres://test:test@127.0.0.1:5432/barbershop_test",
    "postgresql://test:test@[::1]:54329/barbershop_test",
    "postgresql://test:test@LOCALHOST:54329/barbershop_test",
  ])("allows a local database: %s", (url) => {
    expect(assertSafeTestDatabaseUrl(url)).toBe(url);
  });

  it.each([
    ["missing", undefined, /not set/],
    ["empty", "", /not set/],
    ["not a URL", "localhost:5432", /not a valid URL|not a postgres URL/],
    ["wrong protocol", "http://localhost:5432/db", /not a postgres URL/],
    [
      "a Neon pooled host",
      "postgresql://u:p@ep-example-pooler.us-east-1.aws.neon.tech/db",
      /host "ep-example-pooler.us-east-1.aws.neon.tech" is not allowed/,
    ],
    [
      "a Neon direct host",
      "postgresql://u:p@ep-example.us-east-1.aws.neon.tech/db",
      /is not allowed/,
    ],
    ["another machine", "postgresql://u:p@192.168.1.20:5432/db", /is not allowed/],
    [
      "a lookalike host",
      "postgresql://u:p@localhost.example.com:5432/db",
      /is not allowed/,
    ],
    [
      "a host override",
      "postgresql://u:p@localhost:5432/db?host=ep-x.neon.tech",
      /"host" parameter is not allowed/,
    ],
  ])("refuses %s", (_label, url, message) => {
    expect(() => assertSafeTestDatabaseUrl(url)).toThrow(message);
  });

  it("never echoes the password in its error", () => {
    const url = "postgresql://u:secret-password@ep-x.neon.tech/db";
    expect(() => assertSafeTestDatabaseUrl(url)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("secret-password"),
      }),
    );
  });
});
