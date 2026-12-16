import { describe, expect, it } from "vitest";
import { customerDebtItems, type DebtPaymentLike, type DebtSaleLike } from "@/lib/finance";

function sale(id: string, date: string, items: { id: string; name: string; quantity: number; price: number }[]): DebtSaleLike {
  return {
    id,
    sale_date: date,
    created_at: `${date}T10:00:00Z`,
    payment_method: "credit",
    customer_id: "c1",
    sale_items: items.map((item) => ({
      id: item.id,
      item_name: item.name,
      quantity: item.quantity,
      unit_price: item.price,
      unit_cost: 0,
      created_at: `${date}T10:00:00Z`,
    })),
  };
}

function payment(id: string, amount: number): DebtPaymentLike {
  return { id, customer_id: "c1", amount, paid_on: "2026-12-16", created_at: "2026-12-16T12:00:00Z" };
}

const sales = [
  sale("s2", "2026-12-02", [{ id: "i2", name: "Oil", quantity: 2, price: 100 }]),
  sale("s1", "2026-12-01", [{ id: "i1", name: "Sugar", quantity: 1, price: 100 }]),
];

describe("itemized customer debt", () => {
  it("keeps each future debt item's date, quantity, unit price and total", () => {
    const items = customerDebtItems("c1", sales, []);
    expect(items.map((i) => [i.itemId, i.date, i.quantity, i.unitPrice, i.total])).toEqual([
      ["i1", "2026-12-01", 1, 100, 100],
      ["i2", "2026-12-02", 2, 100, 200],
    ]);
  });

  it("a partial payment reduces the oldest item and leaves later items untouched", () => {
    const items = customerDebtItems("c1", sales, [payment("p1", 40)]);
    expect(items.map((i) => [i.itemId, i.paid, i.remaining, i.status])).toEqual([
      ["i1", 40, 60, "partial"],
      ["i2", 0, 200, "unpaid"],
    ]);
  });

  it("a payment completes the oldest item before reducing the next one", () => {
    const items = customerDebtItems("c1", sales, [payment("p1", 150)]);
    expect(items.map((i) => [i.itemId, i.paid, i.remaining, i.status])).toEqual([
      ["i1", 100, 0, "paid"],
      ["i2", 50, 150, "partial"],
    ]);
  });

  it("full payment marks every item paid with nothing remaining", () => {
    const items = customerDebtItems("c1", sales, [payment("p1", 100), payment("p2", 200)]);
    expect(items.map((i) => [i.remaining, i.status])).toEqual([
      [0, "paid"],
      [0, "paid"],
    ]);
  });
});
