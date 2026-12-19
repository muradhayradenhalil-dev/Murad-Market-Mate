import { expect, it } from "vitest";
import { ownerSalesTotals } from "@/lib/finance";
import { canViewOwnerSales } from "@/lib/roles";
it("owner alone may open the cost/profit sales view", () => {
  expect(canViewOwnerSales("owner")).toBe(true);
  for (const role of ["manager", "cashier", "stock", null, undefined])
    expect(canViewOwnerSales(role)).toBe(false);
});
it("one dataset yields consistent sale, item, customer and grand totals", () => {
  const result = ownerSalesTotals([
    {
      sale_id: "s",
      item_id: "i",
      customer_id: "c",
      customer_name: "ሙራድ",
      item_name: "ስኳር",
      quantity: 2,
      selling_total: 240,
      cost_total: 200,
      profit: 40,
    },
    {
      sale_id: "s",
      item_id: "j",
      customer_id: "c",
      customer_name: "ሙራድ",
      item_name: "ውሃ",
      quantity: 3,
      selling_total: 60,
      cost_total: 30,
      profit: 30,
    },
    {
      sale_id: "t",
      item_id: "k",
      customer_id: null,
      customer_name: null,
      item_name: "ስኳር",
      quantity: 1,
      selling_total: 120,
      cost_total: 100,
      profit: 20,
    },
  ]);
  expect(result.salesCount).toBe(2);
  expect(result.revenue).toBe(420);
  expect(result.cost).toBe(330);
  expect(result.profit).toBe(90);
  expect(result.byItem.find((i) => i.name === "ስኳር")).toMatchObject({
    quantity: 3,
    revenue: 360,
    cost: 300,
    profit: 60,
  });
  expect(result.byCustomer.find((c) => c.id === "c")).toMatchObject({
    revenue: 300,
    cost: 230,
    profit: 70,
  });
});
