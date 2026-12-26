import { describe, expect, it } from "vitest";
import { anonymizeInput, barberHoursInput, newServiceInput } from "./input";

const barberId = "00000000-0000-4000-8002-000000000001";
const hours = (...rows: [weekday: number, start: string, end: string][]) =>
  barberHoursInput.safeParse({ barberId, hours: rows.map(([weekday, start, end]) => ({ weekday, start, end })) })
    .success;

describe("barberHoursInput", () => {
  it("accepts hours inside the opening periods, and days off", () => {
    expect(hours([2, "09:00", "12:00"], [2, "13:00", "18:00"], [6, "13:00", "16:00"])).toBe(true);
    expect(hours()).toBe(true);
  });

  it.each([
    ["a closed day", 1, "09:00", "12:00"],
    ["before opening", 2, "08:45", "12:00"],
    ["through lunch", 2, "09:00", "18:00"],
    ["after closing on Saturday", 6, "13:00", "18:00"],
    ["ending before it starts", 2, "11:00", "10:00"],
  ])("refuses %s", (_, weekday, start, end) => {
    expect(hours([weekday, start, end])).toBe(false);
  });

  it("refuses a third period on a day, which the form could not show", () => {
    const result = hours([2, "09:00", "10:00"], [2, "10:30", "12:00"], [2, "13:00", "18:00"]);
    expect(result.success).toBe(false);
  });

  it("refuses periods that overlap, not ones that touch", () => {
    expect(hours([2, "09:00", "11:00"], [2, "10:00", "12:00"])).toBe(false);
    expect(hours([2, "09:00", "10:00"], [2, "10:00", "12:00"])).toBe(true);
  });
});

describe("newServiceInput", () => {
  const valid = { name: " Shave ", durationMinutes: 20, priceCents: 1800 };

  it("trims the name", () => {
    expect(newServiceInput.parse(valid).name).toBe("Shave");
  });

  it.each([{ name: "  " }, { durationMinutes: 0 }, { durationMinutes: 20.5 }, { priceCents: -1 }])(
    "refuses %o",
    (change) => {
      expect(newServiceInput.safeParse({ ...valid, ...change }).success).toBe(false);
    },
  );
});

describe("anonymizeInput", () => {
  it("lower-cases the email", () => {
    expect(anonymizeInput.parse({ email: " Sam@Example.com " }).email).toBe("sam@example.com");
  });
});
