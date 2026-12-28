import { describe, expect, it } from "vitest";
import { customerBalances, lineTotal, roundQuantity, roundTo, saleFromAmount } from "@/lib/finance";
import { saleItems, saleTotal } from "@/lib/scan-session";

describe("sale accuracy rules", () => {
  it("rounds weights and prices before calculating the cent total", () => {
    expect(lineTotal(1.23456, 100)).toBe(123.5);
    expect(lineTotal(1, 1.005)).toBe(1.01);
    expect(roundQuantity(0.0004)).toBe(0);
    expect(roundQuantity(0.0005)).toBe(0.001);
    expect(roundTo(-1.005, 2)).toBe(-1.01);
  });
  it("rounds amount and price before converting Birr into stock quantity", () => {
    expect(saleFromAmount(100.005, 120.004)).toEqual({ quantity: 0.833, unit_price: 120, line_total_birr: 100.01 });
    expect(saleFromAmount(120, 240, 12)).toEqual({ quantity: 6, unit_price: 20, line_total_birr: 120 });
    for (const amount of [0, -1, Infinity, NaN, 0.001]) expect(() => saleFromAmount(amount, 120)).toThrow();
  });
  it("scan previews and saves use the same normalized weight", () => {
    const lines = [{ product: { id: "p", name: "Sugar", unit: "kg", unit_price: 100, unit_cost: 50, stock: 10 }, qty: 1.23456, cost: 50 }];
    expect(saleItems(lines)[0]?.quantity).toBe(1.235);
    expect(saleTotal(lines)).toBe(123.5);
  });
  it("kg and grams preserve their own product base units", () => {
    expect(lineTotal(0.335, 300)).toBe(100.5);
    expect(lineTotal(335, 0.3)).toBe(100.5);
  });
  it("debt changes only with credit, payments and the visible correction", () => {
    const sale = { sale_date: "2025-01-01", payment_method: "credit", customer_id: "c", sale_items: [{ quantity: 2, unit_price: 50, unit_cost: 20 }] };
    const pays = [{ customer_id: "c", amount: 30, paid_on: "2025-01-02" }];
    const corrections = [{ id: "c", balance_adjustment: 10 }];
    expect(customerBalances(["c"], [sale, { ...sale, payment_method: "cash" }], pays, corrections)["c"]?.balance).toBe(80);
    expect(customerBalances(["c"], [{ ...sale, sale_items: [{ quantity: 3, unit_price: 50, unit_cost: 20 }] }], pays, corrections)["c"]?.balance).toBe(130);
    expect(customerBalances(["c"], [], pays, corrections)["c"]?.balance).toBe(-20);
  });
  it("large supported sale totals remain exact", () => {
    expect(lineTotal(99999, 99999.99)).toBe(9999899000.01);
  });
});
