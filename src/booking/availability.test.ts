import { describe, expect, it } from "vitest";
import { freeSlots, isSlotFree, shopDay, type AvailabilityInput } from "./availability";

// Tuesday 2027-01-05. Toronto is UTC-5 in winter, so 09:00 local = 14:00Z.
const TUESDAY = "2027-01-05";
const NOW = new Date("2027-01-04T12:00:00Z"); // Monday, 07:00 local

const utc = (iso: string) => new Date(iso);
const iso = (dates: Date[]) => dates.map((d) => d.toISOString().slice(11, 16));
const busy = (start: string, end: string) => ({ startsAt: utc(start), endsAt: utc(end) });

function input(overrides: Partial<AvailabilityInput> = {}): AvailabilityInput {
  return {
    date: TUESDAY,
    hours: [{ weekday: 2, start: "09:00:00", end: "11:00:00" }],
    durationMinutes: 30,
    timeOff: [],
    appointments: [],
    now: NOW,
    ...overrides,
  };
}

describe("freeSlots", () => {
  it("lists quarter-hour starts that fit the service inside working hours", () => {
    expect(iso(freeSlots(input()))).toEqual([
      "14:00", "14:15", "14:30", "14:45", "15:00", "15:15", "15:30",
    ]);
  });

  it("leaves out a break between two working-hours rows", () => {
    const hours = [
      { weekday: 2, start: "09:00", end: "10:00" },
      { weekday: 2, start: "11:00", end: "12:00" },
    ];
    expect(iso(freeSlots(input({ hours })))).toEqual([
      "14:00", "14:15", "14:30", "16:00", "16:15", "16:30",
    ]);
  });

  it("lets a service run across rows that touch or overlap", () => {
    const hours = [
      { weekday: 2, start: "10:00", end: "11:00" },
      { weekday: 2, start: "09:00", end: "10:00" },
      { weekday: 2, start: "10:30", end: "10:45" },
    ];
    const slots = iso(freeSlots(input({ hours, durationMinutes: 60 })));
    expect(slots).toEqual(["14:00", "14:15", "14:30", "14:45", "15:00"]);
  });

  it("does not offer a service longer than the time left", () => {
    expect(iso(freeSlots(input({ durationMinutes: 50 })))).toEqual([
      "14:00", "14:15", "14:30", "14:45", "15:00",
    ]);
    expect(freeSlots(input({ durationMinutes: 150 }))).toEqual([]);
  });

  it("aligns to the quarter hour when hours start off it", () => {
    const hours = [{ weekday: 2, start: "09:10", end: "10:00" }];
    expect(iso(freeSlots(input({ hours })))).toEqual(["14:15", "14:30"]);
  });

  it("removes slots touched by time off, including partial overlap", () => {
    const timeOff = [busy("2027-01-05T14:40:00Z", "2027-01-05T15:05:00Z")];
    expect(iso(freeSlots(input({ timeOff })))).toEqual(["14:00", "15:15", "15:30"]);
  });

  it("allows back-to-back appointments (half-open ranges)", () => {
    const appointments = [busy("2027-01-05T14:30:00Z", "2027-01-05T15:00:00Z")];
    expect(iso(freeSlots(input({ appointments })))).toEqual([
      "14:00", "15:00", "15:15", "15:30",
    ]);
  });

  it("returns nothing on a day off (no hours that weekday)", () => {
    const hours = [{ weekday: 3, start: "09:00", end: "17:00" }];
    expect(freeSlots(input({ hours }))).toEqual([]);
  });

  it("returns nothing for an invalid date or duration", () => {
    expect(freeSlots(input({ date: "2027-02-30" }))).toEqual([]);
    expect(freeSlots(input({ durationMinutes: 0 }))).toEqual([]);
  });

  describe("booking window", () => {
    it("starts exactly 1 hour from now", () => {
      const now = utc("2027-01-05T13:15:00Z"); // 08:15 local
      expect(iso(freeSlots(input({ now })))[0]).toBe("14:15");
    });

    it("refuses a slot 59 minutes ahead", () => {
      const now = utc("2027-01-05T13:16:00Z");
      expect(iso(freeSlots(input({ now })))[0]).toBe("14:30");
    });

    it("allows exactly 30 days ahead, not 15 minutes more", () => {
      const now = utc("2026-12-06T14:15:00Z"); // 30 days before 2027-01-05 09:15 local
      expect(iso(freeSlots(input({ now })))).toEqual(["14:00", "14:15"]);
    });

    it("does not apply to walk-ins", () => {
      const now = utc("2027-01-05T14:20:00Z");
      expect(iso(freeSlots(input({ now })))).toEqual(["15:30"]);
      expect(freeSlots(input({ now, enforceWindow: false }))).toHaveLength(7);
    });
  });

  describe("daylight saving", () => {
    const sundayHours = [{ weekday: 7, start: "09:00", end: "11:00" }];
    const before = utc("2027-02-28T12:00:00Z");

    it("keeps 9 am local on the day clocks go forward (UTC-4 from 2027-03-14)", () => {
      const slots = freeSlots(input({ date: "2027-03-14", hours: sundayHours, now: before }));
      expect(slots[0].toISOString()).toBe("2027-03-14T13:00:00.000Z");
      expect(slots).toHaveLength(7);
    });

    it("keeps 9 am local on the day clocks go back (UTC-5 from 2027-11-07)", () => {
      const now = utc("2027-10-20T12:00:00Z");
      const slots = freeSlots(input({ date: "2027-11-07", hours: sundayHours, now }));
      expect(slots[0].toISOString()).toBe("2027-11-07T14:00:00.000Z");
      expect(slots).toHaveLength(7);
    });

    it("counts real elapsed time across the jump at 2 am", () => {
      // 01:00-04:00 local is only 2 real hours on the spring day.
      const hours = [{ weekday: 7, start: "01:00", end: "04:00" }];
      const slots = freeSlots(input({ date: "2027-03-14", hours, durationMinutes: 60, now: before }));
      expect(iso(slots)).toEqual(["06:00", "06:15", "06:30", "06:45", "07:00"]);
    });

    it("uses each date's offset, not one fixed conversion", () => {
      const now = utc("2027-03-01T12:00:00Z");
      const saturday = freeSlots(
        input({ date: "2027-03-13", hours: [{ weekday: 6, start: "09:00", end: "10:00" }], now }),
      );
      const monday = freeSlots(
        input({ date: "2027-03-15", hours: [{ weekday: 1, start: "09:00", end: "10:00" }], now }),
      );
      expect(iso(saturday)[0]).toBe("14:00");
      expect(iso(monday)[0]).toBe("13:00");
    });
  });
});

describe("isSlotFree", () => {
  const rest = { ...input(), date: undefined };

  it("accepts an offered slot", () => {
    expect(isSlotFree({ ...rest, startsAt: utc("2027-01-05T14:15:00Z") })).toBe(true);
  });

  it.each([
    ["off the quarter hour", "2027-01-05T14:10:00Z"],
    ["outside working hours", "2027-01-05T08:00:00Z"],
    ["too late to fit", "2027-01-05T15:45:00Z"],
    ["an invalid date", "not a date"],
  ])("refuses a start %s", (_, start) => {
    expect(isSlotFree({ ...rest, startsAt: new Date(start) })).toBe(false);
  });
});

describe("shopDay", () => {
  it("uses the shop-local day, 23 hours long when clocks go forward", () => {
    const day = shopDay(utc("2027-03-14T03:30:00Z")); // 22:30 local on the 13th
    expect(day.date).toBe("2027-03-13");
    const spring = shopDay(utc("2027-03-14T15:00:00Z"));
    expect(spring.start.toISOString()).toBe("2027-03-14T05:00:00.000Z");
    expect(spring.end.toISOString()).toBe("2027-03-15T04:00:00.000Z");
  });
});
