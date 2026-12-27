import { describe, expect, it } from "vitest";
import { bulkToRetail, customerBalances, customerDebtItems, fixedExpenseDue, itemsRevenue, lineTotal, roundTo, saleFromAmount, summarize } from "@/lib/finance";

const sale = (method: string, items: [number, number, number][], customer_id: string | null = null) => ({
  sale_date: "2026-11-24",
  payment_method: method,
  customer_id,
  sale_items: items.map(([quantity, unit_price, unit_cost]) => ({ quantity, unit_price, unit_cost })),
});

describe("daily summary", () => {
  it("revenue is quantity × unit price summed across all sales, credit included", () => {
    const s = summarize([sale("cash", [[2, 50, 30]]), sale("credit", [[1, 100, 70]], "c1")], [], []);
    expect(s.revenue).toBe(200);
  });

  it("net profit is revenue minus item cost minus expenses", () => {
    const s = summarize([sale("cash", [[2, 50, 30]])], [{ amount: 15, expense_date: "2026-11-24" }], []);
    expect(s.grossProfit).toBe(40);
    expect(s.netProfit).toBe(25);
  });

  it("splits revenue by cash, Telebirr, bank and credit", () => {
    const s = summarize(
      [sale("cash", [[1, 10, 0]]), sale("telebirr", [[1, 20, 0]]), sale("bank", [[1, 30, 0]]), sale("credit", [[1, 40, 0]], "c1")],
      [],
      [],
    );
    expect(s.byMethod).toEqual({ cash: 10, telebirr: 20, bank: 30, credit: 40 });
  });

  it("debt repayments are counted as collected, not as new revenue", () => {
    const s = summarize([], [], [{ customer_id: "c1", amount: 80, paid_on: "2026-11-24" }]);
    expect(s.debtCollected).toBe(80);
    expect(s.revenue).toBe(0);
  });
});

describe("customer debt", () => {
  it("balance is credit sales minus repayments, with profit from credit sales", () => {
    const b = customerBalances(
      ["c1"],
      [sale("credit", [[3, 100, 60]], "c1"), sale("cash", [[1, 500, 0]], null)],
      [{ customer_id: "c1", amount: 120, paid_on: "2026-11-24" }],
    );
    expect(b["c1"]?.creditTotal).toBe(300);
    expect(b["c1"]?.paid).toBe(120);
    expect(b["c1"]?.balance).toBe(180);
    expect(b["c1"]?.profit).toBe(120);
  });
});

import { creditLimitCheck } from "@/lib/finance";
describe("credit limit", () => {
  it("blocks credit that pushes the balance over the limit", () => {
    expect(creditLimitCheck(900, 1000, 150).allowed).toBe(false);
    expect(creditLimitCheck(900, 1000, 100).allowed).toBe(true);
  });
  it("no limit allows anything", () => {
    expect(creditLimitCheck(30304.44, null, 5000).allowed).toBe(true);
  });
});

import { equbSummary } from "@/lib/finance";
describe("equbSummary", () => {
  it("paid, received, pot and left to pay", () => {
    const s = equbSummary({ id: "g", contribution: 500, members: 10 }, [
      { group_id: "g", kind: "contribution", amount: 500 },
      { group_id: "g", kind: "contribution", amount: "500" },
      { group_id: "g", kind: "payout", amount: 5000 },
      { group_id: "x", kind: "contribution", amount: 999 },
    ]);
    expect(s).toEqual({ paid: 1000, received: 5000, rounds: 2, pot: 5000, remainingToPay: 4000, net: 4000 });
  });
});

describe("edge cases: zero, negative, decimals and very large numbers", () => {
  it("rounds exact half cents up like the database (0.335 kg × 3 Br = 1.01, not 1.00)", () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(-1.005, 2)).toBe(-1.01);
    expect(roundTo(2.675, 2)).toBe(2.68);
    expect(roundTo(0.0005, 3)).toBe(0.001);
    expect(roundTo(0, 2)).toBe(0);
    expect(lineTotal(0.335, 3)).toBe(1.01);
    expect(lineTotal(1.115, 10)).toBe(11.15);
    expect(lineTotal(0, 50)).toBe(0);
  });
  it("totals a sale as the sum of its rounded lines, matching the customer ledger", () => {
    const items = [{ quantity: 0.335, unit_price: 3, unit_cost: 0 }, { quantity: 0.335, unit_price: 3, unit_cost: 0 }];
    expect(itemsRevenue(items)).toBe(2.02);
    expect(itemsRevenue([])).toBe(0);
  });
  it("keeps very large totals exact to the cent", () => {
    expect(lineTotal(99999, 99999.99)).toBe(9999899000.01);
    expect(itemsRevenue([{ quantity: 1, unit_price: 9999999999.99, unit_cost: 0 }, { quantity: 1, unit_price: 0.01, unit_cost: 0 }])).toBe(10000000000);
  });
  it("keeps three-decimal quantities when converting packs and Birr amounts", () => {
    expect(bulkToRetail(3, 0.125, 90).quantity).toBe(0.375);
    expect(saleFromAmount(10, 80).quantity).toBe(0.125);
    expect(() => saleFromAmount(0, 80)).toThrow();
    expect(() => saleFromAmount(-5, 80)).toThrow();
  });
  it("leaves a customer who overpaid with a negative balance and no open items", () => {
    const sale = { id: "s", created_at: "2026-01-01T00:00:00Z", sale_date: "2026-01-01", payment_method: "credit", customer_id: "c", sale_items: [{ id: "i", item_name: "x", created_at: "2026-01-01T00:00:00Z", quantity: 1, unit_price: 100, unit_cost: 60 }] };
    const pay = { id: "p", created_at: "2026-01-02T00:00:00Z", customer_id: "c", amount: 150, paid_on: "2026-01-02" };
    expect(customerBalances(["c"], [sale], [pay])["c"]?.balance).toBe(-50);
    expect(customerDebtItems("c", [sale], [pay]).every((i) => i.remaining === 0)).toBe(true);
  });
  it("moves a monthly due date to the month's last day instead of skipping the month", () => {
    expect(fixedExpenseDue("2026-01-31", "monthly", "2026-02-01").next).toBe("2026-02-28");
    expect(fixedExpenseDue("2026-03-15", "monthly", "2026-04-01").next).toBe("2026-04-15");
    expect(fixedExpenseDue("2026-12-31", "monthly", "2027-01-01").next).toBe("2027-01-31");
  });
});
