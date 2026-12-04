import { describe, expect, it } from "vitest";
import { fixedExpenseDue } from "@/lib/finance";

describe("fixed expense due dates", () => {
  it("never recorded is due today", () => {
    expect(fixedExpenseDue(null, "monthly", "2026-12-04")).toEqual({ next: "2026-12-04", due: true });
  });
  it("monthly rent paid Nov 4 is due Dec 4, not Dec 3", () => {
    expect(fixedExpenseDue("2026-11-04", "monthly", "2026-12-04").due).toBe(true);
    expect(fixedExpenseDue("2026-11-04", "monthly", "2026-12-03").due).toBe(false);
  });
  it("daily and weekly step one day / seven days", () => {
    expect(fixedExpenseDue("2026-12-03", "daily", "2026-12-04").next).toBe("2026-12-04");
    expect(fixedExpenseDue("2026-12-01", "weekly", "2026-12-04")).toEqual({ next: "2026-12-08", due: false });
  });
});
