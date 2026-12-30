import { describe, expect, it } from "vitest";
import { overdueCredit, type AgingCustomer } from "@/lib/finance";
import { activeTab, bottomTabsFor, moreItemsFor } from "@/lib/nav";
import { STAFF_ROLES } from "@/lib/roles";

describe("bottom bar and More page", () => {
  it("shows the owner exactly Dashboard, Sales, Credit, Stock, More", () => {
    expect(bottomTabsFor("owner").map((n) => n.to)).toEqual(["/dashboard", "/sales", "/credit", "/inventory", "/more"]);
  });
  it("never shows more than five items for any role", () => {
    for (const r of ["owner", ...STAFF_ROLES] as const) expect(bottomTabsFor(r).length).toBeLessThanOrEqual(5);
  });
  it("lists the nine More pages for the owner, in order", () => {
    expect(moreItemsFor("owner").map((n) => n.to)).toEqual(["/expenses", "/accounts", "/closing", "/suppliers", "/equb", "/loans", "/reports", "/advisor", "/settings"]);
  });
  it("keeps Scan out of the bar and lights More for its pages", () => {
    expect(bottomTabsFor("cashier").map((n) => n.to)).toEqual(["/sales", "/credit", "/more"]);
    expect(activeTab("/credit/abc")).toBe("/credit");
    expect(activeTab("/expenses")).toBe("/more");
  });
});

describe("overdue credit on the Dashboard", () => {
  const c = (id: string, worst: AgingCustomer["worst"], balance: number): AgingCustomer => ({ id, name: id, balance, worst, oldest: "", days: 0, buckets: { under30: 0, d30_60: 0, over60: 0 } });
  it("counts 30+ day debt and past-date customers once each", () => {
    const report = { customers: [c("old", "over60", 900), c("mid", "d30_60", 100), c("late", "under30", 50), c("fine", "under30", 70)] };
    expect(overdueCredit(report, ["late", "old"])).toMatchObject({ count: 3, total: 1050 });
    expect(overdueCredit(report).count).toBe(2);
  });
});
