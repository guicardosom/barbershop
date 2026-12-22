import { describe, expect, it } from "vitest";
import { bookingInput } from "./input";

const valid = {
  serviceId: "00000000-0000-4000-8001-000000000001",
  barberId: "any",
  startsAt: "2027-01-05T15:00:00Z",
  submissionId: "4f1c2b9e-8d7a-4c3b-9a1e-0f2d3c4b5a69",
  name: "  Sam Rivera ",
  email: " sam@example.com ",
  phone: "",
};

describe("bookingInput", () => {
  it("accepts a booking, trims text and turns the time into a Date", () => {
    const result = bookingInput.parse(valid);
    expect(result.name).toBe("Sam Rivera");
    expect(result.email).toBe("sam@example.com");
    expect(result.phone).toBeUndefined();
    expect(result.startsAt).toEqual(new Date("2027-01-05T15:00:00Z"));
  });

  it("accepts a barber id and a phone number", () => {
    const result = bookingInput.parse({
      ...valid,
      barberId: "00000000-0000-4000-8002-000000000001",
      phone: "+1 (416) 555-0100",
    });
    expect(result.phone).toBe("+1 (416) 555-0100");
  });

  it.each([
    ["a bad email", { email: "sam@" }],
    ["a bad service id", { serviceId: "1" }],
    ["a bad barber", { barberId: "someone" }],
    ["a missing submission id", { submissionId: undefined }],
    ["an empty name", { name: "   " }],
    ["a time without offset", { startsAt: "2027-01-05T15:00:00" }],
    ["letters in the phone", { phone: "call me" }],
  ])("refuses %s", (_, change) => {
    expect(bookingInput.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});
