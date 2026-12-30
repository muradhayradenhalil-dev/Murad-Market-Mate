import { expect, it } from "vitest";
import { creditLimitCheck, uncheckedPaid } from "@/lib/finance";

it("an employee's unconfirmed payment frees no room for new credit", () => {
  const pays = [{ customer_id: "a", amount: 60, needs_check: true }, { customer_id: "a", amount: 10, needs_check: false }, { customer_id: "b", amount: 5, needs_check: true }];
  expect(uncheckedPaid("a", pays)).toBe(60);
  // Limit 100, taken 100, paid 70: only the confirmed 10 may be taken again.
  expect(creditLimitCheck(30 + uncheckedPaid("a", pays), 100, 10).allowed).toBe(true);
  expect(creditLimitCheck(30 + uncheckedPaid("a", pays), 100, 11).allowed).toBe(false);
});
