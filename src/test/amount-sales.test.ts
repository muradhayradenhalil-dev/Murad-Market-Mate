import { describe, expect, it } from "vitest";
import { itemsCost, itemsRevenue, saleFromAmount } from "@/lib/finance";

describe("amount-based sales", () => {
  it("100 Birr at 200 per kg sells half a kg", () => {
    expect(saleFromAmount(100, 200)).toEqual({ quantity: 0.5, unit_price: 200, line_total_birr: 100 });
  });
  it("30 Birr at 0.2 per gram sells 150 grams", () => {
    expect(saleFromAmount(30, 0.2).quantity).toBe(150);
  });
  it("120 Birr at 240 per dozen sells 6 base units", () => {
    expect(saleFromAmount(120, 240, 12)).toEqual({ quantity: 6, unit_price: 20, line_total_birr: 120 });
  });
  it("keeps exact received Birr and three-decimal stock quantity for fractional weights", () => {
    const computed = saleFromAmount(100, 120);
    expect(computed.quantity).toBe(0.833);
    const item = { ...computed, unit_cost: 60, quantity_precise: computed.quantity };
    expect(itemsRevenue([item])).toBe(100);
    expect(itemsCost([item])).toBe(49.98);
  });
  it("rejects invalid or too-small amounts", () => {
    expect(() => saleFromAmount(0, 100)).toThrow();
    expect(() => saleFromAmount(100, 0)).toThrow();
    expect(() => saleFromAmount(0.01, 200)).toThrow();
  });
});
