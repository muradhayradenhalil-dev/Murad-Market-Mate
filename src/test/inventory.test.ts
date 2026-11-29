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

import { batchProfits } from "@/lib/finance";
describe("profit per batch (FIFO)", () => {
  it("oldest batch is sold first and profit uses each batch's cost", () => {
    const r = batchProfits(
      [
        { id: "a", quantity: 10, unit_cost: 80, date: "2026-01-01" },
        { id: "b", quantity: 10, unit_cost: 90, date: "2026-01-05" },
      ],
      [{ quantity: 12, unit_price: 100 }],
    );
    expect(r[0]).toMatchObject({ sold: 10, left: 0, revenue: 1000, cost: 800, profit: 200 });
    expect(r[1]).toMatchObject({ sold: 2, left: 8, revenue: 200, cost: 180, profit: 20 });
  });
});
