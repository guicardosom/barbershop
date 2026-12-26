import { describe, expect, it } from "vitest";
import { parseMinutesText, parsePriceText } from "./service-text";

describe("the service form's numbers", () => {
  it.each([
    ["35", 3500],
    ["35.5", 3550],
    ["$35.50", 3550],
    ["0", 0],
    ["1000", 100_000],
    ["1000.01", null],
    ["", null],
    ["-5", null],
    ["12.345", null],
    ["free", null],
  ])("reads the price %j", (text, cents) => {
    expect(parsePriceText(text)).toBe(cents);
  });

  it.each([
    ["5", 5],
    [" 240 ", 240],
    ["4", null],
    ["241", null],
    ["30.5", null],
    ["", null],
  ])("reads the length %j", (text, minutes) => {
    expect(parseMinutesText(text)).toBe(minutes);
  });
});
