import { describe, expect, it } from "vitest";
import { priceSuggestions, profitAndLoss, profitBoxSummary, revenueForecast } from "@/lib/finance";

const sale = (q: number, price: number, cost: number) => ({ sale_date: "2026-12-08", payment_method: "cash", customer_id: null, sale_items: [{ quantity: q, unit_price: price, unit_cost: cost }] });

describe("profit and loss", () => {
  it("revenue − item cost − expenses = net", () => {
    const r = profitAndLoss([sale(10, 100, 70)], [{ amount: 667, expense_date: "2026-12-08", category: "rent" }, { amount: 89, expense_date: "2026-12-08", category: "tax" }]);
    expect(r).toMatchObject({ revenue: 1000, cost: 700, grossProfit: 300, expenses: 756, netProfit: -456 });
    expect(r.byCategory[0]).toEqual(["rent", 667]);
  });
});

describe("profit box", () => {
  it("investing moves money out of the box; venture profit does not change the box", () => {
    const r = profitBoxSummary([
      { venture_id: null, kind: "set_aside", amount: 5000 },
      { venture_id: "coffee", kind: "invest", amount: 3000 },
      { venture_id: "coffee", kind: "venture_income", amount: 4000 },
      { venture_id: "coffee", kind: "venture_expense", amount: 500 },
      { venture_id: "coffee", kind: "return", amount: 1000 },
    ]);
    expect(r.box).toBe(3000);
    expect(r.ventures["coffee"]).toMatchObject({ profit: 3500, capital: 5500 });
  });
});

describe("forecast and price suggestions", () => {
  const items = [
    { product_id: "a", date: "2026-12-08", quantity: 28, unit_price: 100, unit_cost: 80 },
    { product_id: "a", date: "2026-11-20", quantity: 14, unit_price: 100, unit_cost: 80 },
  ];
  it("projects 30 days from the last 14-day average", () => {
    expect(revenueForecast(items, "2026-12-08")).toMatchObject({ dailyRevenue: 200, revenue: 6000, profit: 1200, trendPct: 100 });
  });
  it("suggests +5% on rising demand with low stock, cost+15% on thin margin", () => {
    const s = priceSuggestions([{ id: "a", name: "A", unit_price: 100, unit_cost: 80, stock: 5, low_stock_alert: 5 }, { id: "b", name: "B", unit_price: 100, unit_cost: 95, stock: 50, low_stock_alert: 5 }], [...items, { product_id: "b", date: "2026-12-07", quantity: 1, unit_price: 100, unit_cost: 95 }], "2026-12-08");
    expect(s.find((x) => x.id === "a")).toMatchObject({ suggested: 105, reason: "highDemand" });
    expect(s.find((x) => x.id === "b")).toMatchObject({ suggested: 110, reason: "lowMargin" });
  });
});
