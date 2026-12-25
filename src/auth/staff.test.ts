import { describe, expect, it } from "vitest";
import { generatePassword } from "./accounts";
import { scheduleBarberId, type Staff } from "./staff";

const person = { userId: "u", name: "Test", email: "test@example.com" };
const barber: Staff = { ...person, role: "barber", barberId: "mine" };
const owner: Staff = { ...person, role: "owner", barberId: null };

describe("generatePassword", () => {
  it("is 16 unambiguous characters in groups of four", () => {
    const password = generatePassword();
    expect(password).toMatch(/^([A-HJ-NP-Za-km-z2-9]{4}-){3}[A-HJ-NP-Za-km-z2-9]{4}$/);
    expect(generatePassword()).not.toBe(password);
  });
});

describe("scheduleBarberId", () => {
  it("gives a barber only their own schedule", () => {
    expect(scheduleBarberId(barber)).toBe("mine");
    expect(scheduleBarberId(barber, "mine")).toBe("mine");
    expect(scheduleBarberId(barber, "theirs")).toBeNull();
    expect(scheduleBarberId(barber, "")).toBeNull();
  });

  it("gives the owner any schedule", () => {
    expect(scheduleBarberId(owner, "theirs")).toBe("theirs");
    expect(scheduleBarberId(owner)).toBeNull();
    expect(scheduleBarberId({ ...owner, barberId: "mine" })).toBe("mine");
  });
});
