import { describe, expect, it } from "vitest";
import { cashFlowSummary, profitAndLoss } from "@/lib/finance";

const sale = (m: string, qty: number, price: number, cost: number) => ({ sale_date: "2026-12-10", payment_method: m, customer_id: null, sale_items: [{ quantity: qty, unit_price: price, unit_cost: cost }] });

describe("cashFlowSummary", () => {
  const input = {
    sales: [sale("cash", 2, 100, 60), sale("telebirr", 1, 300, 200), sale("credit", 1, 500, 400)],
    expenses: [{ amount: 667, expense_date: "2026-12-10" }, { amount: 89, expense_date: "2026-12-10" }],
    debtPayments: [{ amount: 200 }],
    supplierEntries: [{ kind: "payment", amount: 1000 }, { kind: "delivery", amount: 5000 }],
    equbEntries: [{ kind: "contribution", amount: 3000 }, { kind: "payout", amount: 166300 }],
    loans: [{ amount: 400 }],
    loanRepayments: [{ amount: 150 }],
  };
  it("counts paid sales, repayments, payouts and loan returns as money in", () => {
    const c = cashFlowSummary(input);
    expect(c.salesIn).toBe(500);
    expect(c.moneyIn).toBe(500 + 200 + 166300 + 150);
  });
  it("counts expenses, supplier payments (not deliveries), Equb contributions and loans as money out", () => {
    const c = cashFlowSummary(input);
    expect(c.supplierOut).toBe(1000);
    expect(c.moneyOut).toBe(756 + 1000 + 3000 + 400);
    expect(c.net).toBe(c.moneyIn - c.moneyOut);
  });
  it("keeps supplier payments, Equb and loans out of net profit", () => {
    const pl = profitAndLoss(input.sales, input.expenses);
    expect(pl.revenue).toBe(1000);
    expect(pl.netProfit).toBe(1000 - 720 - 756);
  });
});
