import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { BookingDeps } from "./create-booking";
import { placeBooking } from "./submit";

// Bad input is refused before the database is asked, so these need no database.
const noDeps = {} as BookingDeps;

const valid = () => ({
  serviceId: randomUUID(),
  barberId: "any",
  startsAt: "2027-01-05T15:00:00Z",
  submissionId: randomUUID(),
  name: "Sam Rivera",
  email: "sam@example.com",
  phone: "",
});

describe("placeBooking: bad input", () => {
  it("names the fields that are wrong, in plain words", async () => {
    const result = await placeBooking({ ...valid(), name: "  ", email: "nope", phone: "call me" }, noDeps);
    expect(result).toEqual({
      ok: false,
      reason: "invalid_input",
      fieldErrors: {
        name: "Enter your name.",
        email: "Enter a valid email address, like name@example.com.",
        phone: "Use digits, spaces and + ( ) - . only.",
      },
    });
  });

  it("says when a field is too long", async () => {
    const result = await placeBooking(
      { ...valid(), name: "x".repeat(101), email: `${"a".repeat(250)}@example.com`, phone: "1".repeat(31) },
      noDeps,
    );
    expect(result).toMatchObject({
      reason: "invalid_input",
      fieldErrors: {
        name: "Use 100 characters or fewer for your name.",
        email: "That email address is too long.",
        phone: "Use 30 characters or fewer for your phone number.",
      },
    });
  });

  it("returns no field errors when a field is fine, and never echoes what was typed", async () => {
    const result = await placeBooking({ ...valid(), email: "private-address-without-at" }, noDeps);
    expect(result).toMatchObject({ fieldErrors: { email: expect.any(String) } });
    expect(JSON.stringify(result)).not.toContain("private-address-without-at");
    expect(JSON.stringify(result)).not.toContain("Sam Rivera");
    if (!result.ok && result.reason === "invalid_input") {
      expect(result.fieldErrors.name).toBeUndefined();
    }
  });

  it("refuses a bad service id or start time without marking a field", async () => {
    for (const bad of [{ serviceId: "nope" }, { startsAt: "tomorrow" }, { submissionId: "1" }]) {
      expect(await placeBooking({ ...valid(), ...bad }, noDeps)).toEqual({
        ok: false,
        reason: "invalid_input",
        fieldErrors: {},
      });
    }
  });

  it("refuses something that is not an object", async () => {
    for (const bad of [null, undefined, "book me", 42]) {
      expect(await placeBooking(bad, noDeps)).toMatchObject({ ok: false, reason: "invalid_input" });
    }
  });
});
