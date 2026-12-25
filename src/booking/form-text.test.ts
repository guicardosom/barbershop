import { describe, expect, it } from "vitest";
import { parseClockText, parseDateText } from "./form-text";

describe("parseClockText", () => {
  it.each([
    ["10:45 am", "10:45"],
    ["10:45am", "10:45"],
    [" 2 PM ", "14:00"],
    ["12:00 am", "00:00"],
    ["12:30 p.m.", "12:30"],
    ["14:30", "14:30"],
    ["9:05", "09:05"],
  ])("reads %s", (text, expected) => {
    expect(parseClockText(text)).toBe(expected);
  });

  it.each(["", "25:99", "13 pm", "0 am", "9", "10:60", "ten", "10:45 am today"])(
    "refuses %s",
    (text) => {
      expect(parseClockText(text)).toBeNull();
    },
  );
});

describe("parseDateText", () => {
  it.each(["January 8, 2027", "January 8 2027", "jan 8, 2027", "2027-01-08", " January  8, 2027 "])(
    "reads %s",
    (text) => {
      expect(parseDateText(text)).toBe("2027-01-08");
    },
  );

  it.each(["", "February 30, 2027", "8/1/2027", "January 8", "tomorrow"])("refuses %s", (text) => {
    expect(parseDateText(text)).toBeNull();
  });
});
