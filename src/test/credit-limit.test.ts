import { describe, expect, it } from "vitest";
import { creditLimitCheck, customerBalances } from "@/lib/finance";

const credit = (customer_id: string, amount: number) => ({
  sale_date: "2026-12-04", payment_method: "credit", customer_id,
  sale_items: [{ quantity: 1, unit_price: amount, unit_cost: 0 }],
});
const balanceOf = (sales: ReturnType<typeof credit>[], paid: number[] = []) =>
  customerBalances(["c1"], sales, paid.map((amount) => ({ customer_id: "c1", amount, paid_on: "2026-12-04" })))["c1"]!.balance;

describe("credit sale limit", () => {
  it("blocks a credit sale that pushes the balance over the limit", () => {
    const bal = balanceOf([credit("c1", 900)]);
    const r = creditLimitCheck(bal, 1000, 150);
    expect(r.allowed).toBe(false);
    expect(r.remaining).toBe(100);
  });
  it("allows a credit sale that stays within the limit", () => {
    expect(creditLimitCheck(balanceOf([credit("c1", 900)]), 1000, 50).allowed).toBe(true);
  });
  it("allows a sale that reaches the limit exactly", () => {
    expect(creditLimitCheck(900, 1000, 100).allowed).toBe(true);
  });
  it("repayments free up room under the limit", () => {
    const bal = balanceOf([credit("c1", 1000)], [300]);
    expect(creditLimitCheck(bal, 1000, 250).allowed).toBe(true);
    expect(creditLimitCheck(bal, 1000, 301).allowed).toBe(false);
  });
  it("no limit (empty or 0) allows any amount", () => {
    expect(creditLimitCheck(30304.44, null, 5000).allowed).toBe(true);
    expect(creditLimitCheck(30304.44, 0, 5000).allowed).toBe(true);
  });
  it("handles cents without rounding errors", () => {
    expect(creditLimitCheck(999.9, 1000, 0.1).allowed).toBe(true);
    expect(creditLimitCheck(999.9, 1000, 0.11).allowed).toBe(false);
  });
});
