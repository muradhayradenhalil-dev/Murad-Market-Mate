import { describe, expect, it } from "vitest";
import { customerBalances, customerLedger } from "@/lib/finance";
import { filterLedger, ledgerTotals, monthOfRange } from "@/lib/customer-ledger";

const item = (
  id: string,
  name: string,
  quantity: number,
  unit_price: number,
): {
  id: string;
  item_name: string;
  created_at: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  quantity_precise?: number;
  line_total_birr?: number;
} => ({
  id,
  item_name: name,
  created_at: `2026-01-01T00:00:0${id.length}Z`,
  quantity,
  unit_price,
  unit_cost: 1,
});
const sale = (id: string, date: string, items: ReturnType<typeof item>[]) => ({
  id,
  sale_date: date,
  created_at: `${date}T08:00:00Z`,
  payment_method: "credit",
  customer_id: "c1",
  sale_items: items,
});
const pay = (id: string, date: string, amount: number, method = "cash") => ({
  id,
  customer_id: "c1",
  paid_on: date,
  created_at: `${date}T12:00:00Z`,
  amount,
  method,
});

const sales = [
  sale("s2", "2026-02-10", [item("i3", "ዘይት", 2, 950)]),
  sale("s1", "2026-01-05", [item("i1", "ስኳር", 3, 120), item("i2", "ሩዝ", 10, 64.5)]),
];
const pays = [pay("p1", "2026-01-20", 500), pay("p2", "2026-02-15", 1000, "telebirr")];

describe("customerLedger", () => {
  it("lists items and payments in date order with the balance after every row", () => {
    const l = customerLedger("c1", sales, pays);
    expect(l.rows.map((r) => [r.kind, r.amount, r.balance])).toEqual([
      ["item", 360, 360],
      ["item", 645, 1005],
      ["payment", -500, 505],
      ["item", 1900, 2405],
      ["payment", -1000, 1405],
    ]);
    expect(l).toMatchObject({ purchases: 2905, paid: 1500, balance: 1405 });
    expect(l.rows[4]?.method).toBe("telebirr");
  });

  it("ends on the same balance the credit list shows, including a correction", () => {
    const c = { id: "c1", balance_adjustment: -5, balance_adjusted_on: "2026-01-20" };
    const l = customerLedger("c1", sales, pays, c);
    expect(l.rows[3]).toMatchObject({ kind: "correction", amount: -5, balance: 500 });
    expect(l.balance).toBe(customerBalances(["c1"], sales, pays, [c])["c1"]?.balance);
    expect(l.balance).toBe(1400);
  });

  it("ignores other customers and cash sales", () => {
    const other = [
      { ...sale("s9", "2026-01-01", [item("i9", "x", 1, 50)]), customer_id: "c2" },
      { ...sale("s8", "2026-01-01", [item("i8", "y", 1, 70)]), payment_method: "cash" },
    ];
    expect(
      customerLedger("c1", other, [{ ...pay("p9", "2026-01-02", 10), customer_id: "c2" }]).rows,
    ).toEqual([]);
  });

  it("keeps cents exact across hundreds of rows and balances above 70,000 Br", () => {
    const many = Array.from({ length: 600 }, (_, k) =>
      sale(`s${String(k).padStart(4, "0")}`, "2026-03-01", [item(`i${k}`, "ስኳር", 1, 120.1)]),
    );
    const l = customerLedger("c1", many, []);
    expect(l.rows).toHaveLength(600);
    expect(l.balance).toBe(72060);
    expect(l.rows[599]?.balance).toBe(72060);
  });

  it("uses the weighed quantity and the saved line total of amount-based sales", () => {
    const s = sale("s1", "2026-01-05", [
      { ...item("i1", "ስኳር", 0, 120), quantity_precise: 0.417, line_total_birr: 50 },
    ]);
    expect(customerLedger("c1", [s], []).rows[0]).toMatchObject({
      quantity: 0.417,
      amount: 50,
      balance: 50,
    });
  });
});

describe("filterLedger", () => {
  const rows = customerLedger("c1", sales, pays).rows;

  it("finds items by name, tolerating Amharic spelling variants, and keeps their true balance", () => {
    const found = filterLedger(rows, { q: "ሥኳር" });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: "ስኳር", balance: 360 });
  });

  it("filters a date range and keeps payments inside it", () => {
    const feb = filterLedger(rows, { from: "2026-02-01", to: "2026-02-28" });
    expect(feb.map((r) => r.kind)).toEqual(["item", "payment"]);
    expect(feb[1]?.balance).toBe(1405);
    expect(ledgerTotals(feb)).toEqual({ purchases: 1900, paid: 1000 });
  });

  it("returns everything when nothing is set", () => {
    expect(filterLedger(rows, {})).toBe(rows);
  });
});

describe("monthOfRange", () => {
  it("recognises a whole month only", () => {
    expect(monthOfRange("2026-02-01", "2026-02-28")).toBe("2026-02");
    expect(monthOfRange("2026-02-01", "2026-02-20")).toBe("");
    expect(monthOfRange("2026-02-01", undefined)).toBe("");
  });
});
