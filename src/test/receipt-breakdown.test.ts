import { describe, expect, it } from "vitest";
import { receiptBreakdown } from "@/lib/finance";

describe("wholesale receipt breakdown", () => {
  it("splits two dozens and derives unit cost from the total, not the AI quantity or pack price", () => {
    const result = receiptBreakdown({ packs: 2, unitsPerPack: 12, quantity: 2, lineTotal: 600, unitCost: 300 });
    expect(result).toEqual({ quantity: 24, unitCost: 25, packCost: 300, needsPackSize: false });
  });
  it("recalculates when the pack size or line total is corrected", () => {
    expect(receiptBreakdown({ packs: 3, unitsPerPack: 10, quantity: 3, lineTotal: 900, unitCost: null }).unitCost).toBe(30);
    expect(receiptBreakdown({ packs: 3, unitsPerPack: 20, quantity: 3, lineTotal: 900, unitCost: null }).unitCost).toBe(15);
  });
  it("preserves fractional weight and precision", () => {
    const result = receiptBreakdown({ packs: null, unitsPerPack: null, quantity: 3, lineTotal: 10, unitCost: null });
    expect(result.unitCost).toBeCloseTo(10 / 3, 12);
    expect(receiptBreakdown({ packs: 2, unitsPerPack: 0.5, quantity: 2, lineTotal: 120, unitCost: null }).quantity).toBe(1);
  });
  it("flags an unknown pack size instead of inventing retail units", () => {
    expect(receiptBreakdown({ packs: 2, unitsPerPack: null, quantity: 2, lineTotal: 600, unitCost: null }).needsPackSize).toBe(true);
  });
  it("keeps a printed single-unit cost when the line total is absent", () => {
    expect(receiptBreakdown({ packs: null, unitsPerPack: null, quantity: 8, lineTotal: null, unitCost: 20 }).unitCost).toBe(20);
  });
  it("handles a zero purchase price", () => {
    expect(receiptBreakdown({ packs: 1, unitsPerPack: 12, quantity: 1, lineTotal: 0, unitCost: 50 }).unitCost).toBe(0);
  });
});
