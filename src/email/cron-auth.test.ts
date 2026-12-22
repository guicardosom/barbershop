import { describe, expect, it } from "vitest";
import { isScheduler } from "./cron-auth";

const CRON_SECRET = "x".repeat(32);

describe("isScheduler", () => {
  it("accepts only the exact secret", () => {
    expect(isScheduler(`Bearer ${CRON_SECRET}`, { CRON_SECRET })).toBe(true);
    for (const header of [null, "", CRON_SECRET, "Bearer ", `Bearer ${CRON_SECRET}x`]) {
      expect(isScheduler(header, { CRON_SECRET })).toBe(false);
    }
  });

  it("refuses everything when the secret is missing or short", () => {
    expect(isScheduler("Bearer ", {})).toBe(false);
    expect(isScheduler("Bearer undefined", {})).toBe(false);
    expect(isScheduler("Bearer short", { CRON_SECRET: "short" })).toBe(false);
  });
});
