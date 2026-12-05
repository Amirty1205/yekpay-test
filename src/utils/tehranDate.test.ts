import { describe, expect, it } from "vitest";
import {
  getNextDate,
  getTehranDate,
  getTehranMidnightIso,
} from "./tehranDate";

describe("Tehran date helpers", () => {
  it("uses the Tehran calendar day rather than the browser UTC day", () => {
    expect(getTehranDate(new Date("2026-12-04T20:29:59.999Z"))).toBe(
      "2026-12-04",
    );
    expect(getTehranDate(new Date("2026-12-04T20:30:00.000Z"))).toBe(
      "2026-12-05",
    );
  });

  it("converts Tehran midnight to its correct UTC instant", () => {
    expect(getTehranMidnightIso("2026-12-05")).toBe(
      "2026-12-04T20:30:00.000Z",
    );
  });

  it("gets the following date across month and year boundaries", () => {
    expect(getNextDate("2026-12-31")).toBe("2027-01-01");
    expect(getNextDate("2024-02-28")).toBe("2024-02-29");
  });

  it("rejects invalid date strings", () => {
    expect(getNextDate("2026-02-30")).toBeNull();
    expect(getTehranMidnightIso("not-a-date")).toBeNull();
  });
});
