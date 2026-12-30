import { describe, expect, it } from "vitest";
import { balancesSheet, buildExportXlsx, expensesSheet, salesSheet, stockSheet, type ExportSheet, type ExportText } from "@/lib/data-export";

const same = (x: string) => x;
const text = {
  labels: new Proxy({}, { get: (_, k) => String(k) }),
  sheets: { sales: "ሽያጭ", expenses: "ወጪዎች", stock: "ክምችት", balances: "ቀሪ ሂሳብ" },
  method: same, unit: same, category: same, productCategory: same,
} as unknown as ExportText;
const rows = (s: ExportSheet) => s.data.map((r) => Object.fromEntries(r.map((c, i) => [s.data[0]![i]!.value, c?.value ?? null])));
const sale = (id: string, date: string, customer: string | null, quantity: number, price: number, cost: number) => ({
  id, sale_date: date, created_at: `${date}T08:00:00Z`, payment_method: customer ? "credit" : "cash", customer_id: customer, note: null, customers: customer ? { name: "አበበ" } : null,
  sale_items: [{ item_name: "ስኳር", quantity, unit: "kg", unit_price: price, unit_cost: cost }],
});
const sales = [sale("2", "2026-12-05", "c1", 0.335, 3, 2), sale("1", "2026-12-01", null, 2, 100, 60)];

describe("Excel export of the shop's records", () => {
  it("lists every item sold, oldest first, with cent-exact totals", () => {
    const r = rows(salesSheet(sales, text, true));
    expect(r[1]).toMatchObject({ date: "2026-12-01", quantity: 2, lineTotal: 200, cost: 120, profit: 80 });
    expect(r[2]).toMatchObject({ lineTotal: 1.01, customer: "አበበ" });
    expect(r[3]).toMatchObject({ date: "total", lineTotal: 201.01 });
  });
  it("leaves cost and profit out for people who may not see them", () => {
    const heads = [...salesSheet(sales, text, false).data[0]!, ...stockSheet([], text, false).data[0]!].map((c) => c!.value);
    for (const h of ["cost", "profit", "unitCost", "stockValue"]) expect(heads).not.toContain(h);
  });
  it("adds up expenses and never counts stock below zero as value", () => {
    const e = { created_at: "", category: "rent", description: null, method: "bank", account_id: "a" };
    const r = rows(expensesSheet([{ ...e, expense_date: "2026-12-02", amount: 89 }, { ...e, expense_date: "2026-12-01", amount: "20000.50" }], [{ id: "a", name: "CBE" }], text));
    expect(r[1]).toMatchObject({ date: "2026-12-01", account: "CBE" });
    expect(r[3]!["amount"]).toBe(20089.5);
    const p = { name: "x", category: null, unit: "kg", unit_price: 5, unit_cost: 4, low_stock_alert: 0, expiry_date: null, barcode: null };
    expect(rows(stockSheet([{ ...p, stock: 10 }, { ...p, stock: -3 }], text, true))[3]!["stockValue"]).toBe(40);
  });
  it("shows what each customer owes: credit minus payments plus the correction; archived only while owing", async () => {
    const c = { phone: "+251911000000", credit_limit: null, balance_adjustment: 0, archived: false };
    const s = balancesSheet([{ ...c, id: "c2", name: "=Paid", balance_adjustment: -20 }, { ...c, id: "c1", name: "አበበ", balance_adjustment: 50 }, { ...c, id: "c3", name: "Gone", archived: true }], sales, [{ customer_id: "c1", amount: 0.5 }], text);
    const r = rows(s);
    expect(r[1]).toMatchObject({ name: "አበበ", purchases: 1.01, paid: 0.5, correction: 50, balance: 50.51 });
    expect(r[2]).toMatchObject({ name: "=Paid", balance: 0, advance: 20 });
    expect(r[3]).toMatchObject({ balance: 50.51, advance: 20 });
    expect(r).toHaveLength(4);
    expect((await buildExportXlsx([s])).size).toBeGreaterThan(1000);
  });
});
