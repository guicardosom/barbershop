import { describe, expect, it } from "vitest";
import { withinHours } from "./availability";
import { timeOffInput, walkInInput } from "./staff-input";
import { timeOffRange } from "./time-off";

const iso = (range: { startsAt: Date; endsAt: Date }) => [range.startsAt.toISOString(), range.endsAt.toISOString()];

describe("timeOffRange", () => {
  it("covers whole shop days, across daylight saving", () => {
    // 14 March 2027 is 23 hours long in Toronto.
    expect(iso(timeOffRange({ fromDate: "2027-03-14", toDate: "2027-03-14" }))).toEqual([
      "2027-03-14T05:00:00.000Z",
      "2027-03-15T04:00:00.000Z",
    ]);
  });

  it("reads times on the shop's clock", () => {
    const range = timeOffRange({ fromDate: "2027-01-05", toDate: "2027-01-06", fromTime: "13:00", toTime: "10:00" });
    expect(iso(range)).toEqual(["2027-01-05T18:00:00.000Z", "2027-01-06T15:00:00.000Z"]);
  });
});

describe("staff forms", () => {
  const days = { fromDate: "2027-01-05", toDate: "2027-01-05" };

  it("takes both times or neither, and treats empty fields as left out", () => {
    expect(timeOffInput.safeParse({ ...days, fromTime: "", toTime: "", note: " " }).success).toBe(true);
    expect(timeOffInput.safeParse({ ...days, fromTime: "09:00" }).success).toBe(false);
    expect(timeOffInput.safeParse({ ...days, fromTime: "9am", toTime: "10:00" }).success).toBe(false);
    expect(timeOffInput.safeParse({ ...days, note: "x".repeat(101) }).success).toBe(false);
  });

  it("needs a real time for a walk-in, and no name", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const walkIn = { barberId: id, serviceId: id, submissionId: id, time: "09:05" };
    expect(walkInInput.parse(walkIn)).toMatchObject({ confirmed: false });
    expect(walkInInput.safeParse({ ...walkIn, time: "24:00" }).success).toBe(false);
  });
});

describe("withinHours", () => {
  // Tuesday, with a lunch break.
  const hours = [
    { weekday: 2, start: "09:00", end: "12:00" },
    { weekday: 2, start: "13:00", end: "17:00" },
  ];
  const at = (time: string) => new Date(`2027-01-05T${time}:00-05:00`);

  it("needs the whole visit inside one period", () => {
    expect(withinHours(hours, at("11:30"), at("12:00"))).toBe(true);
    expect(withinHours(hours, at("11:45"), at("12:15"))).toBe(false);
    expect(withinHours(hours, at("12:15"), at("12:45"))).toBe(false);
    expect(withinHours(hours, at("17:00"), at("17:30"))).toBe(false);
  });
});
