import { describe, expect, it } from "vitest";
import { customerBalances, summarize } from "@/lib/finance";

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
