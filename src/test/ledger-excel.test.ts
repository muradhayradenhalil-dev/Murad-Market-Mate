import { describe, expect, it } from "vitest";
import { customerLedger } from "@/lib/finance";
import { ledgerFileName, ledgerSheetData } from "@/lib/ledger-excel";

const labels = {
  customer: "Customer", phone: "Phone", statementDate: "Statement date", date: "Date", item: "Item",
  quantity: "Qty", unitPrice: "Unit price", lineTotal: "Line total", payment: "Payment", balance: "Balance",
  correction: "Balance correction", totalPurchases: "Total purchases", totalPaid: "Total paid", remainingBalance: "Remaining balance",
};

describe("customer ledger Excel export", () => {
  const ledger = customerLedger(
    "c1",
    [
      {
        id: "s1", customer_id: "c1", payment_method: "credit", sale_date: "2026-12-01", created_at: "2026-12-01T08:00:00Z",
        sale_items: [{ id: "i1", item_name: "ስኳር", quantity: 3, unit_price: 120, unit_cost: 100, created_at: "2026-12-01T08:00:00Z" }],
      },
    ],
    [{ id: "p1", customer_id: "c1", amount: 150, paid_on: "2026-12-05", created_at: "2026-12-05T08:00:00Z", method: "telebirr" }],
  );
  const data = ledgerSheetData({
    shopName: "ሙራድ ሾፕ", customerName: "አበበ", phone: "0911000000", today: "2026-12-19",
    rows: ledger.rows, purchases: ledger.purchases, paid: ledger.paid, balance: ledger.balance, labels,
  });
  const values = data.map((row) => row.map((c) => (c ? c.value : null)));

  it("writes one row per item and payment with the running balance and totals", () => {
    expect(values[5]).toEqual(["Date", "Item", "Qty", "Unit price", "Line total", "Payment", "Balance"]);
    expect(values[6]).toEqual(["2026-12-01", "ስኳር", 3, 120, 360, null, 360]);
    expect(values[7]).toEqual(["2026-12-05", "Payment · telebirr", null, null, null, 150, 210]);
    expect(values.at(-3)).toEqual([null, "Total purchases", null, null, 360]);
    expect(values.at(-2)).toEqual([null, "Total paid", null, null, null, 150]);
    expect(values.at(-1)).toEqual([null, "Remaining balance", null, null, null, null, 210]);
  });

  it("never contains the purchase cost or profit", () => {
    const flat = values.flat();
    expect(flat).not.toContain(100); // unit cost
    expect(flat).not.toContain(300); // total cost
    expect(flat).not.toContain(60); // profit
    expect(JSON.stringify(data)).not.toMatch(/cost|profit/i);
  });

  it("keeps the phone number as text and makes a safe file name", () => {
    expect(data[2]?.[1]).toMatchObject({ value: "0911000000", type: String });
    expect(ledgerFileName("አብዱል አዚዝ/1", "2026-12-19")).toBe("አብዱል-አዚዝ-1-2026-12-19.xlsx");
  });
});
