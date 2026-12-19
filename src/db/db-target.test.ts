import { describe, expect, it } from "vitest";
import { describeDbTarget } from "./db-target";

describe("describeDbTarget", () => {
  it("returns only the host for a direct connection", () => {
    expect(
      describeDbTarget(
        "postgresql://someone:secret@ep-example.region.aws.neon.tech/db?sslmode=require",
      ),
    ).toEqual({ host: "ep-example.region.aws.neon.tech", pooled: false });
  });

  it("recognises a pooled host", () => {
    expect(
      describeDbTarget(
        "postgres://someone:secret@ep-example-pooler.region.aws.neon.tech/db",
      ).pooled,
    ).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not a URL", "secret"],
    ["wrong protocol", "https://someone:secret@example.com/db"],
    ["password cut by a slash", "postgresql://someone:12/secret@example.com/db"],
    ["no user", "postgresql://secret/db"],
    ["a host override", "postgresql://someone:secret@localhost/db?host=other"],
    ["an encoded hyphen", "postgresql://someone:secret@ep-x%2Dpooler.test/db"],
    ["an encoded dot", "postgresql://someone:secret@ep-x-pooler%2Etest/db"],
  ])("refuses %s without echoing it", (_label, value) => {
    expect(() => describeDbTarget(value)).toThrow(/DATABASE_URL_UNPOOLED/);
    expect(() => describeDbTarget(value)).not.toThrow(/secret/);
  });
});
