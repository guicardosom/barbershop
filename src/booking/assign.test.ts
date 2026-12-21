import { describe, expect, it } from "vitest";
import { rankBarbers } from "./assign";

describe("rankBarbers", () => {
  it("puts the barber with the fewest appointments first", () => {
    expect(
      rankBarbers([
        { id: "a", name: "Ana", appointmentsThatDay: 3 },
        { id: "b", name: "Ben", appointmentsThatDay: 1 },
        { id: "c", name: "Cam", appointmentsThatDay: 2 },
      ]),
    ).toEqual(["b", "c", "a"]);
  });

  it("breaks ties by name, ignoring case", () => {
    expect(
      rankBarbers([
        { id: "1", name: "theo", appointmentsThatDay: 2 },
        { id: "2", name: "Dana", appointmentsThatDay: 2 },
        { id: "3", name: "Marco", appointmentsThatDay: 2 },
      ]),
    ).toEqual(["2", "3", "1"]);
  });

  it("falls back to id when names match, and does not change its input", () => {
    const barbers = [
      { id: "z", name: "Sam", appointmentsThatDay: 0 },
      { id: "y", name: "Sam", appointmentsThatDay: 0 },
    ];
    expect(rankBarbers(barbers)).toEqual(["y", "z"]);
    expect(barbers[0].id).toBe("z");
  });
});
