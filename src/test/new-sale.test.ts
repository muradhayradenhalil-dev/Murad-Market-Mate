import { describe, expect, it } from "vitest";
import { cashChange, stepSaleQuantity } from "@/lib/finance";

describe("New sale page", () => {
  it("plus and minus keep a typed weight and never reach zero", () => {
    expect(stepSaleQuantity("1", "piece", 1)).toBe(2);
    expect(stepSaleQuantity("1.25", "kg", 1)).toBe(2.25);
    expect(stepSaleQuantity("1.25", "kg", -1)).toBe(0.25);
    expect(stepSaleQuantity("0.25", "kg", -1)).toBe(0.25);
    expect(stepSaleQuantity("100", "g", 1)).toBe(200);
    expect(stepSaleQuantity("", "piece", 1)).toBe(1);
  });
  it("works out the change to the cent, or what is missing", () => {
    expect(cashChange(123.45, 200)).toEqual({ change: 76.55, missing: 0 });
    expect(cashChange(200, 150)).toEqual({ change: 0, missing: 50 });
    expect(cashChange(50, 50)).toEqual({ change: 0, missing: 0 });
  });
});
