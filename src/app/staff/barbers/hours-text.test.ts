import { describe, expect, it } from "vitest";
import { dayText, readDay, type DayText } from "./hours-text";
import { crowdedDays } from "../../../owner/crowded-days";

const TUESDAY = 2;
const read = (...typed: DayText) => readDay(TUESDAY, typed);
const error = (...typed: DayText) => {
  const result = read(...typed);
  return "error" in result ? result.error : null;
};

describe("the weekly hours form", () => {
  it("reads two periods, one period and a day off", () => {
    expect(read("9:00 am", "12:00 pm", "1pm", "18:00")).toEqual({
      periods: [
        { weekday: 2, start: "09:00", end: "12:00" },
        { weekday: 2, start: "13:00", end: "18:00" },
      ],
    });
    expect(read("", "", "1:00 pm", "5:00 pm")).toEqual({
      periods: [{ weekday: 2, start: "13:00", end: "17:00" }],
    });
    expect(read("", "", "", "")).toEqual({ periods: [] });
  });

  it("marks what cannot be read, and a missing end", () => {
    expect(error("nine", "12:00 pm", "", "")).toEqual({
      message: "Enter a time like 9:00 am.",
      fields: [true, false, false, false],
    });
    expect(error("9:00 am", "", "", "")?.fields).toEqual([false, true, false, false]);
  });

  it("marks only the period that is backwards", () => {
    expect(error("9:00 am", "12:00 pm", "5:00 pm", "2:00 pm")).toEqual({
      message: "The end time must be after the start time.",
      fields: [false, false, true, true],
    });
  });

  it("refuses hours outside the shop's, naming them", () => {
    expect(error("8:00 am", "12:00 pm", "", "")).toEqual({
      message: "Outside opening hours. The shop is open 9 am to 12 pm and 1 pm to 6 pm.",
      fields: [true, true, false, false],
    });
  });

  it("puts a single afternoon period in the afternoon boxes", () => {
    expect(dayText([{ weekday: 2, start: "13:00", end: "17:00" }])).toEqual(["", "", "1:00 pm", "5:00 pm"]);
    expect(dayText([{ weekday: 2, start: "09:00", end: "12:00" }])).toEqual(["9:00 am", "12:00 pm", "", ""]);
    expect(dayText([])).toEqual(["", "", "", ""]);
  });
});

describe("crowdedDays", () => {
  it("names the days with more periods than the form can show", () => {
    const rows = [2, 2, 2, 3, 3].map((weekday) => ({ weekday }));
    expect(crowdedDays(rows)).toEqual([2]);
  });
});
