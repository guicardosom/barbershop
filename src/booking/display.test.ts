import { describe, expect, it } from "vitest";
import {
  adjacentDay,
  bookableDates,
  formatDayHeading,
  formatPrice,
  formatTime,
  formatWhen,
  groupSlots,
  periodOf,
  shopToday,
  weekStrip,
} from "./display";

// Toronto is UTC-5 in winter and UTC-4 in summer. In 2027, daylight saving
// starts on Sunday March 14.
describe("formatTime", () => {
  it("shows shop time with a.m. and p.m.", () => {
    expect(formatTime(new Date("2027-01-05T15:00:00Z"))).toBe("10:00 a.m.");
    expect(formatTime(new Date("2027-01-05T14:15:00Z"))).toBe("9:15 a.m.");
    expect(formatTime(new Date("2027-01-05T17:00:00Z"))).toBe("12:00 p.m.");
    expect(formatTime(new Date("2027-01-05T17:30:00Z"))).toBe("12:30 p.m.");
    expect(formatTime(new Date("2027-01-05T05:00:00Z"))).toBe("12:00 a.m.");
    expect(formatTime(new Date("2027-01-05T23:45:00Z"))).toBe("6:45 p.m.");
  });

  it("keeps 9 a.m. at 9 a.m. across daylight saving", () => {
    expect(formatTime(new Date("2027-03-13T14:00:00Z"))).toBe("9:00 a.m."); // UTC-5
    expect(formatTime(new Date("2027-03-14T13:00:00Z"))).toBe("9:00 a.m."); // UTC-4
  });
});

describe("formatPrice", () => {
  it("drops .00 and keeps other cents", () => {
    expect(formatPrice(3500)).toBe("$35");
    expect(formatPrice(3550)).toBe("$35.50");
    expect(formatPrice(0)).toBe("$0");
    expect(formatPrice(205)).toBe("$2.05");
  });
});

describe("formatDayHeading and formatWhen", () => {
  it("names the day in full", () => {
    expect(formatDayHeading("2026-12-21")).toBe("Monday, December 21");
  });

  it("shows the day and the start and end", () => {
    const start = new Date("2026-12-21T15:15:00Z");
    const end = new Date("2026-12-21T15:45:00Z");
    expect(formatWhen(start, end)).toBe("Mon, Dec 21 · 10:15 a.m. – 10:45 a.m.");
  });
});

describe("periodOf", () => {
  it("splits at noon and 5 p.m. shop time", () => {
    expect(periodOf(new Date("2027-01-05T16:45:00Z"))).toBe("morning"); // 11:45
    expect(periodOf(new Date("2027-01-05T17:00:00Z"))).toBe("afternoon"); // 12:00
    expect(periodOf(new Date("2027-01-05T21:45:00Z"))).toBe("afternoon"); // 16:45
    expect(periodOf(new Date("2027-01-05T22:00:00Z"))).toBe("evening"); // 17:00
  });
});

describe("groupSlots", () => {
  it("groups in order, adds the end time and leaves empty groups out", () => {
    const groups = groupSlots(
      ["2027-01-05T14:00:00Z", "2027-01-05T15:15:00Z", "2027-01-05T22:00:00Z"],
      30,
    );
    expect(groups.map((g) => g.period)).toEqual(["morning", "evening"]);
    expect(groups[0].times).toEqual([
      { startsAt: "2027-01-05T14:00:00Z", start: "9:00 a.m.", end: "9:30 a.m." },
      { startsAt: "2027-01-05T15:15:00Z", start: "10:15 a.m.", end: "10:45 a.m." },
    ]);
    expect(groups[1].label).toBe("Evening");
  });

  it("returns no groups for no slots", () => {
    expect(groupSlots([], 30)).toEqual([]);
  });
});

describe("shopToday", () => {
  it("is the shop's date, not UTC's", () => {
    // 01:30 UTC on Jan 5 is still 20:30 on Jan 4 in Toronto.
    expect(shopToday(new Date("2027-01-05T01:30:00Z"))).toBe("2027-01-04");
    expect(shopToday(new Date("2027-01-05T15:00:00Z"))).toBe("2027-01-05");
  });
});

describe("bookableDates", () => {
  it("runs from 1 hour ahead to 30 days ahead, in shop dates", () => {
    // Sunday Jan 3, 23:30 in Toronto: 1 hour ahead is already Monday Jan 4.
    const now = new Date("2027-01-04T04:30:00Z");
    expect(bookableDates(now)).toEqual({ first: "2027-01-04", last: "2027-02-02" });
  });
});

describe("weekStrip", () => {
  // Monday December 21 2026, 10:00 in Toronto.
  const monday = new Date("2026-12-21T15:00:00Z");

  it("shows Monday to Sunday and stops the previous arrow on the first week", () => {
    const strip = weekStrip("2026-12-21", monday);
    expect(strip.days.map((d) => d.dayOfMonth)).toEqual([21, 22, 23, 24, 25, 26, 27]);
    expect(strip.days[0].weekday).toBe("Mon");
    expect(strip.days.every((d) => !d.disabled)).toBe(true);
    expect(strip.rangeLabel).toBe("Dec 21 – 27");
    expect(strip.previousWeek).toBeNull();
    expect(strip.nextWeek).toBe("2026-12-28");
  });

  it("disables days before the first bookable day", () => {
    const wednesday = new Date("2026-12-23T15:00:00Z");
    const strip = weekStrip("2026-12-23", wednesday);
    expect(strip.days.map((d) => d.disabled)).toEqual([true, true, false, false, false, false, false]);
  });

  it("names a range across two months", () => {
    const strip = weekStrip("2026-12-30", monday);
    expect(strip.rangeLabel).toBe("Dec 28 – Jan 3");
    expect(strip.previousWeek).toBe("2026-12-21");
    expect(strip.nextWeek).toBe("2027-01-04");
  });

  it("lands on the first bookable day when going back into a part-bookable week", () => {
    const wednesday = new Date("2026-12-23T15:00:00Z");
    expect(weekStrip("2026-12-30", wednesday).previousWeek).toBe("2026-12-23");
  });

  it("stops the next arrow and disables days past 30 days ahead", () => {
    // 30 days after Monday Dec 21 10:00 is Wednesday Jan 20.
    const strip = weekStrip("2027-01-20", monday);
    expect(strip.days.map((d) => d.disabled)).toEqual([false, false, false, true, true, true, true]);
    expect(strip.nextWeek).toBeNull();
    expect(strip.previousWeek).toBe("2027-01-11");
  });

  it("has seven distinct days in the week daylight saving starts", () => {
    const march = new Date("2027-03-01T15:00:00Z");
    const strip = weekStrip("2027-03-14", march);
    expect(strip.days.map((d) => d.dayOfMonth)).toEqual([8, 9, 10, 11, 12, 13, 14]);
    expect(strip.rangeLabel).toBe("Mar 8 – 14");
    expect(strip.nextWeek).toBe("2027-03-15");
  });
});

describe("adjacentDay", () => {
  const now = new Date("2026-12-21T15:00:00Z");

  it("moves one day and stops at the edges of the window", () => {
    expect(adjacentDay("2026-12-22", -1, now)).toBe("2026-12-21");
    expect(adjacentDay("2026-12-21", -1, now)).toBeNull();
    expect(adjacentDay("2027-01-19", 1, now)).toBe("2027-01-20");
    expect(adjacentDay("2027-01-20", 1, now)).toBeNull();
  });
});
