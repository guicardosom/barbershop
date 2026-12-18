import { describe, expect, it } from "vitest";
import { buildHealthPayload } from "./health";

describe("buildHealthPayload", () => {
  const now = new Date("2026-12-17T15:00:00.000Z");

  it("reports ok when the database is up", () => {
    expect(buildHealthPayload(true, now)).toEqual({
      status: "ok",
      database: "up",
      timestamp: "2026-12-17T15:00:00.000Z",
    });
  });

  it("reports error when the database is down", () => {
    expect(buildHealthPayload(false, now)).toEqual({
      status: "error",
      database: "down",
      timestamp: "2026-12-17T15:00:00.000Z",
    });
  });
});
