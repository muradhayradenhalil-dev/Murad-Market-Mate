import { describe, expect, it } from "vitest";
import { customerProfit, highestBalances } from "@/lib/finance";

describe("owner dashboard", () => {
  it("lists customers by highest balance and leaves out those who owe nothing", () => {
    const customers = [
      { id: "a", name: "አበበ" },
      { id: "b", name: "ከበደ" },
      { id: "c", name: "ፋጡማ" },
      { id: "d", name: "ሀና" },
    ];
    const balances = { a: { balance: 500 }, b: { balance: 72000 }, c: { balance: 0 }, d: { balance: -20 } };
    expect(highestBalances(customers, balances)).toEqual([
      { id: "b", name: "ከበደ", balance: 72000 },
      { id: "a", name: "አበበ", balance: 500 },
    ]);
  });

  it("totals profit from one customer and per item, ignoring other customers", () => {
    const line = (customer_id: string, item_name: string, quantity: number, selling_total: number, cost_total: number) => ({
      sale_id: `${customer_id}-${item_name}-${selling_total}`,
      item_id: `i-${customer_id}-${item_name}-${selling_total}`,
      customer_id,
      customer_name: customer_id,
      item_name,
      quantity,
      selling_total,
      cost_total,
      profit: selling_total - cost_total,
    });
    const result = customerProfit(
      [
        line("a", "ስኳር", 2, 240, 200),
        line("a", "ዘይት", 1, 900, 750),
        line("a", "ስኳር", 1, 120, 100),
        line("b", "ስኳር", 5, 600, 500),
      ],
      "a",
    );
    expect(result.revenue).toBe(1260);
    expect(result.cost).toBe(1050);
    expect(result.profit).toBe(210);
    expect(result.items.map((i) => [i.name, i.quantity, i.profit])).toEqual([
      ["ዘይት", 1, 150],
      ["ስኳር", 3, 60],
    ]);
  });
});
