import { describe, expect, it } from "vitest";
import { productAdvice, productProfit, productProfitTrend, productRankingSummary, productTrend, rankProducts } from "@/lib/finance";
import { activeTab } from "@/lib/nav";
import { periodRange, periodSearch } from "@/lib/product-period";
import { canOpen, permissionLocked } from "@/lib/roles";

const base = { unit_price: 10, stock: 60, created_on: "2026-01-01", first_sold_on: "2026-01-05", last_sold_on: "2026-12-30", line_count: 3, quantity: 30, revenue: 300, cost: 240, loss: 0 };
const run = (o: Partial<typeof base> = {}, from = "2026-12-01") => productProfit({ ...base, ...o }, from, "2026-12-30", "2026-12-30");

describe("product profit", () => {
  it("gives profit, margin, average per day and days to sell the stock", () => {
    expect(run()).toMatchObject({ profit: 60, margin: 20, days: 30, dailyRevenue: 10, dailyQuantity: 1, stockDays: 60, slow: false });
  });
  it("averages a new product only over the days it existed", () => {
    expect(run({ created_on: "2026-12-21", first_sold_on: "2026-12-22" })).toMatchObject({ days: 10, dailyRevenue: 30 });
  });
  it("shows the loss when sold below cost, even if other sales keep it in profit", () => {
    expect(run({ cost: 350, loss: 50 })).toMatchObject({ profit: -50, loss: 50, margin: -16.7 });
    expect(run({ loss: 5 })).toMatchObject({ profit: 60, loss: 5 });
  });
  it("marks slow products: over 60 days of stock, or unsold for 30 days", () => {
    expect(run({ stock: 61 }).slow).toBe(true);
    expect(run({ last_sold_on: "2026-11-30", line_count: 0, quantity: 0, revenue: 0, cost: 0 })).toMatchObject({ slow: true, unsold: true, margin: null, stockDays: null });
    expect(run({ last_sold_on: "2026-12-01" }).unsold).toBe(false);
    expect(run({ stock: 0 }).slow).toBe(false);
  });
});

it("ranks by profit, keeps unsold products last and filters losses and unsold", () => {
  const row = (name: string, profit: number, loss = 0, sold = true, unsold = false) => ({ name, result: { profit, loss, sold, unsold } });
  const rows = [row("none", 0, 0, false, true), row("a", 5), row("c", -9, 9), row("b", 50, 2)];
  const names = (r: Parameters<typeof rankProducts>[1]) => rankProducts(rows, r).map((x) => x.name);
  expect(names("most")).toEqual(["b", "a", "c", "none"]);
  expect(names("least")).toEqual(["c", "a", "b", "none"]);
  expect(names("loss")).toEqual(["c", "b"]);
  expect(names("unsold")).toEqual(["none"]);
});

it("lines each day up with the same day of the previous period and keeps every sale in long periods", () => {
  const rows = [{ sale_date: "2026-12-30", revenue: 10 }, { sale_date: "2026-12-24", revenue: 3 }, { sale_date: "2026-12-23", revenue: 4 }, { sale_date: "2026-12-17", revenue: 7 }, { sale_date: "2026-12-16", revenue: 99 }];
  const week = productTrend(rows, "2026-12-24", "2026-12-30").points;
  expect(week).toHaveLength(7);
  expect(week[0]).toEqual({ date: "2026-12-24", current: 3, previous: 7 });
  expect(week[6]).toEqual({ date: "2026-12-30", current: 10, previous: 4 });
  const year = productTrend([{ sale_date: "2025-12-31", revenue: 1 }, { sale_date: "2026-12-30", revenue: 2 }], "2025-12-31", "2026-12-30").points;
  expect(year.reduce((s, p) => s + p.current, 0)).toBe(3);
  expect(year[0]?.date).toBe("2025-12-31");
});

it("reads the chosen period from the address and repairs bad dates", () => {
  expect(periodRange({}, "2026-12-30")).toEqual({ from: "2026-12-01", to: "2026-12-30" });
  expect(periodRange(periodSearch({ period: 7 }), "2026-12-30").from).toBe("2026-12-24");
  expect(periodSearch({ period: "custom", from: "2026-02-31", to: "x" })).toEqual({ period: "custom" });
  expect(periodRange({ period: "custom", from: "2027-01-05", to: "2027-02-01" }, "2026-12-30")).toEqual({ from: "2026-12-30", to: "2026-12-30" });
});

it("opens product profit for the owner and permitted managers only", () => {
  const on = { see_profit: true, see_credit: true, edit_stock: true, delete_records: true, record_credit: true, export_data: true };
  for (const p of ["/products", "/products/abc"]) {
    expect(canOpen("owner", p, on)).toBe(true);
    expect(canOpen("manager", p, on)).toBe(true);
    expect(canOpen("manager", p, { ...on, see_profit: false })).toBe(false);
    for (const r of ["cashier", "viewer", "stock"] as const) expect(canOpen(r, p, on)).toBe(false);
    expect(activeTab(p)).toBe("/inventory");
  }
  for (const r of ["cashier", "viewer", "stock"] as const) expect(permissionLocked(r, "see_profit")).toBe(true);
  expect(permissionLocked("manager", "see_profit")).toBe(false);
});


it("summarizes all products in the selected period, including unsold and partial-loss products", () => {
  const rows = [
    { name: "Tomato", result: run({ revenue: 1300, cost: 1000 }) },
    { name: "Loss", result: run({ revenue: 100, cost: 150, loss: 50 }) },
    { name: "Mixed", result: run({ revenue: 200, cost: 190, loss: 20 }) },
    { name: "Idle", result: run({ line_count: 0, revenue: 0, cost: 0 }) },
  ];
  expect(productRankingSummary(rows)).toMatchObject({ profit: 260, best: { name: "Tomato", result: { profit: 300 } }, lossCount: 2, loss: 70, notSold: 1 });
  expect(rankProducts(rows, "unsold").map((p) => p.name)).toEqual(["Idle"]);
  expect(productRankingSummary([])).toEqual({ profit: 0, best: null, lossCount: 0, loss: 0, notSold: 0 });
});

it("uses saved cost for profit trends, including negative days and every long-period point", () => {
  const rows = [{ sale_date: "2026-12-01", revenue: 1300, cost: 1000 }, { sale_date: "2026-12-30", revenue: 10, cost: 25 }];
  const trend = productProfitTrend(rows, "2026-12-01", "2026-12-30");
  expect(trend.points[0]?.current).toBe(300);
  expect(trend.points.at(-1)?.current).toBe(-15);
  expect(productProfitTrend(rows, "2026-01-01", "2026-12-30").points.reduce((s,p) => s + p.current, 0)).toBe(285);
});

it("gives short advice for loss, no sales and slow low-margin products only", () => {
  expect(productAdvice(run({ loss: 1 }))).toBe("rankAdviceLoss");
  expect(productAdvice(run({ line_count: 0 }))).toBe("rankAdviceNone");
  expect(productAdvice(run({ stock: 100, revenue: 300, cost: 270 }))).toBe("rankAdviceSlow");
  expect(productAdvice(run({ stock: 100, revenue: 300, cost: 269.7 }))).toBeNull();
  expect(productAdvice(run())).toBeNull();
});
