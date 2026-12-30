import { describe, expect, it } from "vitest";
import { closingResult, dayCash, previousClosing, type DayCashInput } from "@/lib/finance";
import { canOpen } from "@/lib/roles";

const sale = (method: string, price: number, qty = 1) => ({ sale_date: "2026-12-30", payment_method: method, customer_id: null, sale_items: [{ quantity: qty, unit_price: price, unit_cost: 1 }] });
const input: DayCashInput = {
  accounts: [{ id: "bank", kind: "bank" }, { id: "box", kind: "cash" }],
  sales: [sale("cash", 100.1, 3), sale("telebirr", 500), sale("credit", 900)],
  payments: [{ amount: 200, method: "cash" }, { amount: 70, method: "bank", account_id: "bank" }],
  expenses: [{ amount: 50.25, method: "cash" }, { amount: 667, method: "cash", account_id: "bank" }, { amount: 5, method: "cash", account_id: "box" }],
  supplierEntries: [{ kind: "payment", amount: 80, method: "cash" }, { kind: "delivery", amount: 999, method: null }, { kind: "payment", amount: 400, method: null, equb_entry_id: "e1" }],
  equbEntries: [{ kind: "payout", amount: 400, supplier_id: "s1" }, { kind: "contribution", amount: 30 }, { kind: "contribution", amount: 60, account_id: "bank" }],
  loans: [{ amount: 20 }],
  loanRepayments: [{ amount: 10, method: "cash" }, { amount: 11, method: "bank" }],
  accountTxns: [
    { account_id: "box", direction: "out", amount: 15 },
    { account_id: "box", direction: "out", amount: 5, expense_id: "x" },
    { account_id: "bank", direction: "in", amount: 1000 },
    { account_id: "box", direction: "in", amount: 40, transfer_id: "t" },
  ],
};

describe("end-of-day closing", () => {
  it("counts only money that really passed through the cash drawer", () => {
    const r = dayCash(input);
    expect(r.cashIn).toBe(550.3); // 300.30 cash sales + 200 debt payment + 10 loan repaid + 40 moved in from the bank
    expect(r.cashOut).toBe(200.25); // 55.25 expenses + 80 supplier + 30 Equb + 20 loan + 15 other
  });
  it("names a shortage, a surplus and what is left for tomorrow", () => {
    expect(closingResult(100, 510.3, 200.25, 400, 300)).toEqual({ expected: 410.05, difference: -10.05, left: 100 });
    expect(closingResult(0, 0.1, 0, 0.3, 0).difference).toBe(0.2);
  });
  it("starts from the last closing that was not reopened", () => {
    const c = (closing_date: string, reopened_at: string | null = null) => ({ closing_date, reopened_at });
    expect(previousClosing([c("2026-12-27"), c("2026-12-29", "x"), c("2026-12-28"), c("2026-12-30")], "2026-12-30")?.closing_date).toBe("2026-12-28");
    expect(previousClosing([], "2026-12-30")).toBeNull();
  });
  it("is for the owner, and managers who see credit and stock", () => {
    const p = { see_profit: false, see_credit: true, edit_stock: true, delete_records: true, record_credit: true, export_data: true };
    expect(canOpen("owner", "/closing")).toBe(true);
    expect(canOpen("manager", "/closing", p)).toBe(true);
    expect(canOpen("manager", "/closing", { ...p, see_credit: false })).toBe(false);
    expect(canOpen("manager", "/closing", { ...p, edit_stock: false })).toBe(false);
    for (const r of ["cashier", "stock", "viewer"] as const) expect(canOpen(r, "/closing", p)).toBe(false);
  });
});
