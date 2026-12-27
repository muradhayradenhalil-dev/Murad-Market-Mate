import { describe, expect, it } from "vitest";
import { customerBalances, hasPurchaseCost, profitDetails, profitAndLoss, summarize, type SaleLike } from "@/lib/finance";

const credit: SaleLike = { sale_date: "2026-12-20", payment_method: "credit", customer_id: "customer", sale_items: [{ quantity: 3, unit_price: 100, unit_cost: 70 }] };
const payment = { customer_id: "customer", amount: 200, paid_on: "2026-12-20" };

describe("owner profit rule", () => {
  it("counts only (selling price minus cost) times quantity for an unpaid credit sale", () => {
    expect(summarize([credit], [], []).grossProfit).toBe(90);
    expect(customerBalances(["customer"], [credit], [])["customer"]?.balance).toBe(300);
  });
  it("does not add the remaining balance to profit after a partial payment", () => {
    expect(customerBalances(["customer"], [credit], [payment])["customer"]?.balance).toBe(100);
    const summary = summarize([credit], [], [payment]);
    expect(summary.grossProfit).toBe(90);
    expect(summary.netProfit).toBe(90);
    expect(summary.debtCollected).toBe(200);
  });
  it("counts repayment on a later day as debt collected, never profit", () => {
    expect(summarize([], [], [{ ...payment, amount: 300, paid_on: "2026-12-21" }])).toMatchObject({ revenue: 0, grossProfit: 0, netProfit: 0, debtCollected: 300 });
  });
  it("is identical for paid and unpaid sales", () => {
    for (const payment_method of ["cash", "telebirr", "bank", "credit"]) expect(summarize([{ ...credit, payment_method }], [], []).grossProfit).toBe(90);
  });
  it("details show sale-time quantities/prices and deduct expenses only for net", () => {
    const expenses = [{ amount: 25, expense_date: "2026-12-20" }];
    const details = profitDetails([credit], expenses);
    expect(details.lines[0]).toMatchObject({ quantity: 3, sellingPrice: 100, costPrice: 70, profit: 90 });
    expect(details.summary.grossProfit).toBe(90);
    expect(details.summary.netProfit).toBe(65);
    expect(profitAndLoss([credit], expenses).netProfit).toBe(65);
  });
  it("preserves precise quantity and exact amount-sale totals", () => {
    const sale = { ...credit, sale_items: [{ quantity: 0.33, quantity_precise: 0.333, unit_price: 30, unit_cost: 18, line_total_birr: 10 }] };
    expect(profitDetails([sale], []).summary.grossProfit).toBe(4.01);
    expect(profitDetails([sale], []).lines[0]?.quantity).toBe(0.333);
  });
  it("shows any cent-rounding difference explicitly to match the tapped total", () => {
    const sale = { ...credit, sale_items: Array.from({ length: 3 }, () => ({ quantity: 0.333, unit_price: 1, unit_cost: 0.5 })) };
    const details = profitDetails([sale], []);
    // Each line sells for 0.33 (0.99 in all); the cost of 0.4995 rounds to 0.50 once, not line by line.
    expect(details.summary.revenue).toBe(0.99);
    expect(details.summary.grossProfit).toBe(0.49);
    expect(details.rounding).toBe(0.01);
    expect(Math.round((details.lines.reduce((sum, l) => sum + l.profit, 0) + details.rounding) * 100) / 100).toBe(details.summary.grossProfit);
  });
  it("never treats an omitted purchase cost as an explicit zero", () => {
    expect(hasPurchaseCost("")).toBe(false);
    expect(hasPurchaseCost(" ")).toBe(false);
    expect(hasPurchaseCost("-1")).toBe(false);
    expect(hasPurchaseCost("not a number")).toBe(false);
    expect(hasPurchaseCost("0")).toBe(true);
    expect(hasPurchaseCost("70")).toBe(true);
  });
});