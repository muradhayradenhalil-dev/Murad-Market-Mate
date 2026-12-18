import { describe, expect, it } from "vitest";
import { customerStatement, creditDeadlineReminders } from "@/lib/customer-statements";
import { customerBalances } from "@/lib/finance";
const sale = { id: "s", customer_id: "c", sale_date: "2026-12-16", created_at: "2026-12-16", payment_method: "credit", sale_items: [{ id: "i", created_at: "2026-12-16", item_name: "Sugar", quantity: 2, unit_price: 100, unit_cost: 40 }] };
describe("customer statements and deadlines", () => {
  it("statement contains only item details and selling amounts, never profit or purchase cost", () => {
    expect(customerStatement([sale])).toEqual({ items: [{ date: "2026-12-16", name: "Sugar", quantity: 2, price: 100, total: 200 }], total: 200 });
  });
  it("reports outstanding debt due within three days or overdue", () => {
    const balances = customerBalances(["c"], [sale], []);
    expect(creditDeadlineReminders([{ id: "c", name: "Customer", credit_due_on: "2026-12-16" }], balances, "2026-12-18")).toEqual([{ id: "c", name: "Customer", amount: 200, due: "2026-12-16", status: "overdue", kind: "deadline" }]);
    expect(creditDeadlineReminders([{ id: "c", name: "Customer", credit_due_on: "2026-12-21" }], balances, "2026-12-18")).toHaveLength(1);
    expect(creditDeadlineReminders([{ id: "c", name: "Customer", credit_due_on: "2026-12-22" }], balances, "2026-12-18")).toHaveLength(0);
  });
  it("paid-up and archived customers receive no deadline reminder", () => {
    const paid = customerBalances(["c"], [sale], [{ customer_id: "c", amount: 200, paid_on: "2026-12-18" }]);
    expect(creditDeadlineReminders([{ id: "c", name: "Customer", credit_due_on: "2026-12-16" }], paid, "2026-12-18")).toEqual([]);
    expect(creditDeadlineReminders([{ id: "c", name: "Customer", archived: true, credit_due_on: "2026-12-16" }], customerBalances(["c"], [sale], []), "2026-12-18")).toEqual([]);
  });
});
