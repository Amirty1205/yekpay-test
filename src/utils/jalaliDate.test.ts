import { describe, expect, it } from "vitest";
import {
  formatJalaliDate,
  getJalaliMonthLength,
  gregorianDateToJalali,
  jalaliDateToGregorian,
} from "./jalaliDate";
import { getNextDate, getTehranMidnightIso } from "./tehranDate";

describe("Jalali date conversion", () => {
  it("converts Gregorian dates to Persian calendar dates", () => {
    expect(gregorianDateToJalali("2026-03-21")).toEqual({
      year: 1405,
      month: 1,
      day: 1,
    });
    expect(gregorianDateToJalali("2026-12-06")).toEqual({
      year: 1405,
      month: 9,
      day: 15,
    });
    expect(formatJalaliDate("2026-12-06")).toBe("1405/09/15");
  });

  it("converts selected Jalali dates back to Gregorian ISO dates", () => {
    expect(
      jalaliDateToGregorian({ year: 1405, month: 1, day: 1 }),
    ).toBe("2026-03-21");
    expect(
      jalaliDateToGregorian({ year: 1405, month: 9, day: 15 }),
    ).toBe("2026-12-06");
  });

  it("respects Jalali month and leap-year lengths", () => {
    expect(getJalaliMonthLength(1405, 1)).toBe(31);
    expect(getJalaliMonthLength(1405, 7)).toBe(30);
    expect(getJalaliMonthLength(1404, 12)).toBe(29);
    expect(getJalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliDateToGregorian({ year: 1404, month: 12, day: 30 })).toBeNull();
    expect(jalaliDateToGregorian({ year: 1403, month: 12, day: 30 })).toBe(
      "2025-03-20",
    );
    expect(gregorianDateToJalali("2026-02-30")).toBeNull();
  });

  it("keeps selected Jalali date ranges on the existing Tehran API boundaries", () => {
    const from = jalaliDateToGregorian({ year: 1405, month: 9, day: 15 });
    expect(from).toBe("2026-12-06");
    if (!from) throw new Error("Expected a valid Gregorian date");

    const nextDate = getNextDate(from);
    expect(getTehranMidnightIso(from)).toBe("2026-12-05T20:30:00.000Z");
    expect(nextDate ? getTehranMidnightIso(nextDate) : null).toBe(
      "2026-12-06T20:30:00.000Z",
    );
  });
});
