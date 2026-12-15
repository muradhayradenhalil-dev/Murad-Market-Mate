import { describe, expect, it } from "vitest";
import { dailySummary } from "@/lib/daily-summary";

describe("dailySummary", () => {
  it("totals sales by method, stock in/out and customer payments", () => {
    const s = dailySummary(
      [{ payment_method: "cash", sale_items: [{ quantity: 3, unit_price: 120, unit_cost: 100 }] }, { payment_method: "telebirr", sale_items: [{ quantity: 1, unit_price: 50, unit_cost: 30 }] }],
      [{ product_id: "p", kind: "sale", quantity: -3 }, { product_id: "p", kind: "in", quantity: 10 }],
      [{ amount: 650, method: "cash" }, { amount: 450, method: "cash" }],
    );
    expect(s.revenue).toBe(410);
    expect(s.profit).toBe(80);
    expect(s.byMethod).toEqual({ cash: 360, telebirr: 50 });
    expect(s.stock["p"]).toEqual({ in: 10, out: 3 });
    expect(s.paymentsTotal).toBe(1100);
  });
});
