import { describe, expect, it } from "vitest";
import { lineTotal, stockStatus } from "@/lib/finance";

describe("weight pricing", () => {
  it("total price is weight × price per kg", () => {
    expect(lineTotal(2.35, 180)).toBe(423);
    expect(lineTotal(0.5, 99.9)).toBe(49.95);
  });
});

describe("stock status", () => {
  it("zero or less is out of stock", () => {
    expect(stockStatus(0, 5)).toBe("out");
  });
  it("at or below the alert level is low", () => {
    expect(stockStatus(5, 5)).toBe("low");
    expect(stockStatus(6, 5)).toBe("ok");
  });
  it("no alert level means only out-of-stock is flagged", () => {
    expect(stockStatus(1, 0)).toBe("ok");
  });
});

import { bulkToRetail, expiryStatus } from "@/lib/finance";
describe("bulk to retail", () => {
  it("3 sacks of 50 kg at 4500 Br gives 150 kg at 90 Br/kg", () => {
    expect(bulkToRetail(3, 50, 4500)).toEqual({ quantity: 150, unitCost: 90, totalCost: 13500 });
  });
});
describe("expiry", () => {
  it("flags expired, soon (7 days) and ok", () => {
    expect(expiryStatus("2026-01-09", "2026-01-10")).toBe("expired");
    expect(expiryStatus("2026-01-17", "2026-01-10")).toBe("soon");
    expect(expiryStatus("2026-01-18", "2026-01-10")).toBe("ok");
    expect(expiryStatus(null, "2026-01-10")).toBe("none");
  });
});
