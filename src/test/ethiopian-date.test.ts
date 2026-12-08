import { describe, expect, it } from "vitest";
import { ethiopianToGregorian, resolveReceiptDate } from "@/lib/ethiopian-date";

describe("Ethiopian receipt dates", () => {
  it("converts New Year Meskerem 1, 2017 to 11 Sep 2024", () => expect(ethiopianToGregorian(2017, 1, 1)).toBe("2024-09-11"));
  it("converts Meskerem 1, 2016 (after a leap year) to 12 Sep 2023", () => expect(ethiopianToGregorian(2016, 1, 1)).toBe("2023-09-12"));
  it("converts Genna, Tahsas 29 2017, to 7 Jan 2025", () => expect(ethiopianToGregorian(2017, 4, 29)).toBe("2025-01-07"));
  it("rejects day 31 and a 6th Pagume in a non-leap year", () => {
    expect(ethiopianToGregorian(2017, 2, 31)).toBeNull();
    expect(ethiopianToGregorian(2017, 13, 6)).toBeNull();
    expect(ethiopianToGregorian(2015, 13, 6)).toBe("2023-09-11");
  });
  it("reads the short year 23-03-019 as Hidar 23, 2019", () =>
    expect(resolveReceiptDate({ calendar: "ethiopian", year: 19, month: 3, day: 23, confident: true })).toEqual({ date: ethiopianToGregorian(2019, 3, 23), uncertain: false }));
  it("flags low confidence, unknown calendar and missing parts as uncertain", () => {
    expect(resolveReceiptDate({ calendar: "ethiopian", year: 2019, month: 3, day: 23, confident: false }).uncertain).toBe(true);
    expect(resolveReceiptDate({ calendar: "unknown", year: 2019, month: 3, day: 23, confident: true })).toEqual({ date: null, uncertain: true });
    expect(resolveReceiptDate(null)).toEqual({ date: null, uncertain: true });
  });
  it("keeps valid Gregorian dates and rejects 31 Feb", () => {
    expect(resolveReceiptDate({ calendar: "gregorian", year: 2026, month: 12, day: 3, confident: true }).date).toBe("2026-12-03");
    expect(resolveReceiptDate({ calendar: "gregorian", year: 2026, month: 2, day: 31, confident: true }).date).toBeNull();
  });
});
