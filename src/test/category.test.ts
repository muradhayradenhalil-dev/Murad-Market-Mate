import { describe, expect, it } from "vitest";
import { categoryReport } from "@/lib/finance";

describe("category report", () => {
  const products = [
    { id: "a", category: "Grains", stock: 10, unit_cost: 80 },
    { id: "b", category: "Drinks", stock: 5, unit_cost: 20 },
  ];
  it("totals sales, profit, stock value and payment methods per category", () => {
    const [drinks, grains] = categoryReport(products, [
      { product_id: "a", quantity: 2, unit_price: 100, unit_cost: 80, payment_method: "cash" },
      { product_id: "a", quantity: 1, unit_price: 100, unit_cost: 80, payment_method: "credit" },
      { product_id: "b", quantity: 3, unit_price: 15, unit_cost: 20, payment_method: "bank" },
    ]);
    expect(grains).toMatchObject({ revenue: 300, cost: 240, profit: 60, stockValue: 800 });
    expect(grains!.byMethod).toMatchObject({ cash: 200, credit: 100 });
    expect(drinks).toMatchObject({ revenue: 45, profit: -15, stockValue: 100 });
    expect(drinks!.byMethod.bank).toBe(45);
  });
});
