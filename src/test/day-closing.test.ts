import { describe, expect, it } from "vitest";
import { closers, closingDue, hourLabel, REMINDER_HOURS, shopHour, sumOf } from "@/lib/day-closing";
import { errorKey } from "@/lib/errors";
import { closingResult } from "@/lib/finance";
import { bottomTabsFor, moreItemsFor } from "@/lib/nav";
import { canOpen } from "@/lib/roles";
import { isTransientSaleError, saleErrorKey } from "@/lib/sale-save-errors";

describe("end-of-day closing", () => {
  it("names a shortage, a surplus and what is left for tomorrow", () => {
    expect(closingResult(100, 510.3, 200.25, 400, 300)).toEqual({ expected: 410.05, difference: -10.05, left: 100 });
    expect(closingResult(0, 0.1, 0, 0.3, 0).difference).toBe(0.2);
    expect(sumOf({ a: 0.1, b: 0.2 })).toBe(0.3);
  });
  it("can be done by the owner, managers and cashiers, from the More page", () => {
    const p = { see_profit: false, see_credit: false, edit_stock: false, delete_records: false, record_credit: false, export_data: false };
    for (const r of ["owner", "manager", "cashier"] as const) expect(canOpen(r, "/closing", p)).toBe(true);
    for (const r of ["stock", "viewer"] as const) expect(canOpen(r, "/closing", p)).toBe(false);
    expect(moreItemsFor("cashier").map((n) => n.to)).toEqual(["/closing"]);
    expect(bottomTabsFor("cashier").at(-1)?.to).toBe("/more");
  });
  it("reminds from the chosen hour until the day is closed", () => {
    expect(closingDue(20, 19, false)).toBe(false);
    expect(closingDue(20, 20, false)).toBe(true);
    expect(closingDue(20, 23, true)).toBe(false);
    expect(closingDue(null, 23, false)).toBe(false);
    expect(shopHour(Date.parse("2026-12-30T17:05:00Z"))).toBe(20);
    expect(hourLabel(18, true)).toBe("ምሽት 12 ሰዓት (6:00 PM)");
    expect(hourLabel(20, true)).toBe("ምሽት 2 ሰዓት (8:00 PM)");
    expect(new Set(REMINDER_HOURS.map((h) => hourLabel(h, true))).size).toBe(12);
  });
  it("explains a locked day and never retries it by itself", () => {
    const e = { message: "This day is closed. The owner can reopen it.", code: "P0001" };
    expect(errorKey(e, true)).toBe("errDayClosed");
    expect(saleErrorKey(e)).toBe("errDayClosed");
    expect(isTransientSaleError(e)).toBe(false);
  });
  it("lists each closer once for the filter", () => {
    expect(closers([{ closed_by: "a", closed_by_name: null }, { closed_by: "b", closed_by_name: "Sara" }, { closed_by: "a", closed_by_name: null }])).toEqual([{ id: "a", name: "" }, { id: "b", name: "Sara" }]);
  });
});
