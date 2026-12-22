import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { openingHourRows, shopStatus } from "./shop-hours";

/** The status sentence at a Toronto wall-clock time, e.g. "2026-12-22T09:00". */
function statusAt(local: string): string {
  const { lead, rest } = shopStatus(DateTime.fromISO(local, { zone: "America/Toronto" }).toJSDate());
  return `${lead}${rest}`;
}

// December 22, 2026 is a Tuesday.
describe("shopStatus", () => {
  it.each([
    ["2026-12-22T00:00", "Closed, opens today at 9 am"],
    ["2026-12-22T08:59", "Closed, opens today at 9 am"],
    ["2026-12-22T09:00", "Open now, until 12 pm"],
    ["2026-12-22T11:59", "Open now, until 12 pm"],
    ["2026-12-22T12:00", "Closed for lunch, back at 1 pm"],
    ["2026-12-22T12:59", "Closed for lunch, back at 1 pm"],
    ["2026-12-22T13:00", "Open now, until 6 pm"],
    ["2026-12-22T17:59", "Open now, until 6 pm"],
    ["2026-12-22T18:00", "Closed, opens Wednesday at 9 am"],
    ["2026-12-25T18:00", "Closed, opens Saturday at 9 am"],
    ["2026-12-26T11:00", "Open now, until 12 pm"],
    ["2026-12-26T12:30", "Closed for lunch, back at 1 pm"],
    ["2026-12-26T15:59", "Open now, until 4 pm"],
    ["2026-12-26T16:00", "Closed, opens Tuesday at 9 am"],
    ["2026-12-27T10:00", "Closed, opens Tuesday at 9 am"],
    ["2026-12-28T10:00", "Closed, opens Tuesday at 9 am"],
  ])("at %s says %s", (local, expected) => {
    expect(statusAt(local)).toBe(expected);
  });

  it("says open only when the shop is open", () => {
    expect(shopStatus(new Date("2026-12-22T15:00:00Z")).open).toBe(true);
    expect(shopStatus(new Date("2026-12-22T17:00:00Z")).open).toBe(false);
  });

  it.each([
    // Clocks go forward on March 14, 2027: 9 am is 14:00Z before and 13:00Z after.
    ["2027-03-13T13:59:00Z", false],
    ["2027-03-13T14:00:00Z", true],
    ["2027-03-16T12:59:00Z", false],
    ["2027-03-16T13:00:00Z", true],
    // Clocks go back on November 7, 2027.
    ["2027-11-06T13:00:00Z", true],
    ["2027-11-09T13:59:00Z", false],
    ["2027-11-09T14:00:00Z", true],
  ])("uses Toronto time across daylight saving: %s open is %s", (instant, open) => {
    expect(shopStatus(new Date(instant)).open).toBe(open);
  });
});

describe("openingHourRows", () => {
  it("lists the week with am and pm", () => {
    expect(openingHourRows()).toEqual([
      { label: "Tuesday to Friday", ranges: ["9 am to 12 pm", "1 pm to 6 pm"] },
      { label: "Saturday", ranges: ["9 am to 12 pm", "1 pm to 4 pm"] },
      { label: "Sunday and Monday", ranges: [] },
    ]);
  });
});
