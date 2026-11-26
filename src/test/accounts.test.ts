import { describe, expect, it } from "vitest";
import { accountDayReport } from "@/lib/finance";

describe("account daily report", () => {
  const accounts = [{ id: "cbe", opening_balance: 1000 }, { id: "tb", opening_balance: 0 }];
  const txns = [
    { account_id: "cbe", direction: "in", amount: 500, txn_date: "2026-11-25" },
    { account_id: "cbe", direction: "out", amount: 200, txn_date: "2026-11-26" },
    { account_id: "cbe", direction: "in", amount: 50, txn_date: "2026-11-26" },
    { account_id: "cbe", direction: "in", amount: 99, txn_date: "2026-11-27" },
    { account_id: "tb", direction: "in", amount: 300, txn_date: "2026-11-26" },
  ];
  const r = accountDayReport(accounts, txns, "2026-11-26");

  it("opening includes starting balance and earlier movements", () => {
    expect(r["cbe"]?.opening).toBe(1500);
  });
  it("closing is opening plus money in minus money out on the day", () => {
    expect(r["cbe"]?.inflow).toBe(50);
    expect(r["cbe"]?.outflow).toBe(200);
    expect(r["cbe"]?.closing).toBe(1350);
  });
  it("each account is tracked separately; current includes later days", () => {
    expect(r["tb"]?.closing).toBe(300);
    expect(r["cbe"]?.current).toBe(1449);
  });
});
