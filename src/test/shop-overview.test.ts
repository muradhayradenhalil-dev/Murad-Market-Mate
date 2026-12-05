import { describe, expect, it } from "vitest";
import { shopOverview } from "@/lib/finance";

describe("shopOverview", () => {
  it("values stock at cost, counts low/out, ignores negative stock, sums Equb", () => {
    const r = shopOverview(
      [
        { stock: 10, unit_cost: 12.5, low_stock_alert: 2 },
        { stock: 2, unit_cost: 100, low_stock_alert: 5 },
        { stock: -1, unit_cost: 50, low_stock_alert: 0 },
      ],
      [{ kind: "contribution", amount: 200 }, { kind: "contribution", amount: 200 }, { kind: "payout", amount: 1000 }],
    );
    expect(r).toEqual({ stockValue: 325, low: 1, out: 1, equbPaid: 400, equbReceived: 1000 });
  });
});
