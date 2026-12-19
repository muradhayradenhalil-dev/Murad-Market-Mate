import { describe, expect, it } from "vitest";
import { ADVISOR_RULES, advisorInstructions, buildAdvisorSnapshot, type AdvisorInput } from "@/lib/advisor";
import { canOpen } from "@/lib/roles";

const today = "2026-12-18";
const item = (product_id: string, item_name: string, quantity: number, unit_price: number, unit_cost: number) => ({ id: `${product_id}-${quantity}`, created_at: "2026-12-01T00:00:00Z", product_id, item_name, quantity, unit_price, unit_cost });
const input: AdvisorInput = {
  sales: [
    { sale_date: "2026-12-10", payment_method: "cash", customer_id: null, sale_items: [item("sugar", "Sugar", 10, 120, 100), item("oil", "Oil", 2, 500, 450)] },
    { sale_date: "2026-11-01", payment_method: "cash", customer_id: null, sale_items: [item("sugar", "Sugar", 5, 120, 100)] },
  ],
  expenses: [{ amount: 100, expense_date: "2026-12-05", category: "rent" }, { amount: 50, expense_date: "2026-11-02", category: "rent" }],
  products: [
    { id: "sugar", name: "Sugar", unit: "kg", unit_price: 120, unit_cost: 100, stock: 0, low_stock_alert: 5 },
    { id: "oil", name: "Oil", unit: "liter", unit_price: 500, unit_cost: 450, stock: 3, low_stock_alert: 5 },
    { id: "soap", name: "Soap", unit: "piece", unit_price: 30, unit_cost: 20, stock: 40, low_stock_alert: 5 },
  ],
  customers: [{ id: "c1", name: "Abebe" }, { id: "c2", name: "Paid Up" }],
  creditSales: [
    { id: "s1", created_at: "2026-08-01T00:00:00Z", sale_date: "2026-08-01", payment_method: "credit", customer_id: "c1", sale_items: [item("soap", "Soap", 10, 30, 20)] },
    { id: "s2", created_at: "2026-12-01T00:00:00Z", sale_date: "2026-12-01", payment_method: "credit", customer_id: "c2", sale_items: [item("soap", "Soap", 5, 30, 20)] },
  ],
  payments: [{ id: "p1", created_at: "2026-12-02T00:00:00Z", customer_id: "c2", amount: 150, paid_on: "2026-12-02" }],
};

describe("AI advisor figures", () => {
  const s = buildAdvisorSnapshot(input, today);

  it("reports the last 30 days with the same profit math as Reports, against the 30 days before", () => {
    // 10 × 120 + 2 × 500 = 2,200 revenue; cost 1,000 + 900; expenses 100.
    expect(s.last_30_days).toMatchObject({ revenue: 2200, cost_of_items: 1900, gross_profit: 300, expenses: 100, net_profit: 200, sales_count: 1 });
    expect(s.previous_30_days).toMatchObject({ revenue: 600, net_profit: 50 });
    expect(s.change_pct.revenue).toBe(266.67);
  });

  it("ranks best sellers and lists what to restock, out of stock first", () => {
    expect(s.top_products_last_30_days.map((p) => p.name)).toEqual(["Sugar", "Oil"]);
    expect(s.top_products_last_30_days[0]).toMatchObject({ quantity: 10, revenue: 1200, profit: 200 });
    expect(s.stock.to_restock.map((p) => [p.name, p.status])).toEqual([["Sugar", "out"], ["Oil", "low"]]);
    expect(s.stock.unsold_examples).toEqual(["Soap"]);
    expect(s.stock.value_at_cost).toBe(2150);
  });

  it("includes only customers who still owe, with the age of their debt", () => {
    expect(s.customer_credit.total_owed).toBe(300);
    expect(s.customer_credit.largest).toEqual([{ name: "Abebe", balance: 300, oldest_unpaid_since: "2026-08-01" }]);
    expect(s.customer_credit.by_age_days["over 60"]).toBe(300);
  });

  it("gives the model the computed figures and forbids inventing or saving", () => {
    const text = advisorInstructions(s, "am");
    expect(text).toContain('"net_profit":200');
    expect(text).toContain("Amharic");
    expect(ADVISOR_RULES).toContain("Never invent");
    expect(ADVISOR_RULES).toContain("cannot record");
  });
});

describe("advisor access", () => {
  it("is open to the owner and managers only", () => {
    expect(canOpen("owner", "/advisor")).toBe(true);
    expect(canOpen("manager", "/advisor")).toBe(true);
    expect(canOpen("cashier", "/advisor")).toBe(false);
    expect(canOpen("stock", "/advisor")).toBe(false);
  });
});
