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
