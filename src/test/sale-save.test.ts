import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { saveSale } from "@/lib/sale-save";

describe("one way to save a sale", () => {
  it("sends the sale, its items and the retry id in a single database call", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "sale-1", error: null });
    const id = await saveSale({ rpc } as never, { sale_date: "2026-12-27", payment_method: "cash", customer_id: null, note: null, items: [{ item_name: "Water", quantity: 2, unit_price: 40 }], request_id: "req-1" });
    expect(id).toBe("sale-1");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("save_sale", expect.objectContaining({ p_request_id: "req-1", p_sale_id: null, p_items: [expect.objectContaining({ quantity: 2 })] }));
  });
  it("throws the backend's own error so nothing is reported as saved", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "Credit limit exceeded" } });
    await expect(saveSale({ rpc } as never, { sale_date: "2026-12-27", payment_method: "credit", customer_id: "c", note: null, items: [] })).rejects.toMatchObject({ message: "Credit limit exceeded" });
  });
  it("manual, scan and voice all go through it and nothing else calls the database save", () => {
    const read = (f: string) => readFileSync(f, "utf8");
    expect(read("src/lib/shop-data.ts")).toContain("saveSale(supabase, input)");
    expect(read("src/lib/voice-tools.server.ts")).toContain("saveSale(db,");
    for (const f of ["src/lib/shop-data.ts", "src/lib/voice-tools.server.ts", "src/routes/_authenticated/scan.tsx", "src/components/shop/NewSaleDialog.tsx", "src/lib/pending-sales.ts"])
      expect(read(f)).not.toContain('rpc("save_sale"');
  });
});

import { accountTxnSource } from "@/lib/finance";
import { shopDateISO } from "@/lib/format";

describe("review fixes", () => {
  it("only a manual account movement has no source and may be deleted directly", () => {
    expect(accountTxnSource({})).toBeNull();
    expect(accountTxnSource({ sale_id: "s" })).toBe("sale");
    expect(accountTxnSource({ expense_id: "e" })).toBe("expense");
    expect(accountTxnSource({ equb_entry_id: "q" })).toBe("equb");
    expect(accountTxnSource({ debt_payment_id: "p" })).toBe("payment");
    expect(accountTxnSource({ supplier_entry_id: "x" })).toBe("supplier");
  });
  it("today is Ethiopia's day whatever zone the phone is set to", () => {
    expect(shopDateISO(new Date("2026-12-27T20:59:59Z"))).toBe("2026-12-27");
    expect(shopDateISO(new Date("2026-12-27T21:00:00Z"))).toBe("2026-12-28");
  });
});

import { periodChange, previousPeriod, priceSuggestions, stockBarPct } from "@/lib/finance";
import { isTransientSaleError } from "@/lib/sale-save-errors";

describe("fixes found in review", () => {
  it("compares a period with the same number of days just before it", () => {
    expect(previousPeriod("2026-12-21", "2026-12-27")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(previousPeriod("2026-03-01", "2026-03-01")).toEqual({ from: "2026-02-28", to: "2026-02-28" });
  });
  it("shows the change in percent, and none when there is nothing earlier", () => {
    expect(periodChange(1500, 1000)).toBe(50);
    expect(periodChange(750, 1000)).toBe(-25);
    expect(periodChange(100, -200)).toBe(150);
    expect(periodChange(500, 0)).toBeNull();
  });
  it("suggests prices only for items that actually sold", () => {
    const products = [
      { id: "sold", name: "Sold", unit_price: 100, unit_cost: 95, stock: 5, low_stock_alert: 2 },
      { id: "idle", name: "Idle", unit_price: 100, unit_cost: 95, stock: 5, low_stock_alert: 2 },
    ];
    const items = [{ product_id: "sold", quantity: 2, unit_price: 100, unit_cost: 95, date: "2026-12-26" }];
    expect(priceSuggestions(products, items as never, "2026-12-27").map((s) => s.id)).toEqual(["sold"]);
  });
  it("draws the stock bar empty when finished and full at three times the alert level", () => {
    expect(stockBarPct(0, 5)).toBe(0);
    expect(stockBarPct(5, 5)).toBe(33);
    expect(stockBarPct(30, 5)).toBe(100);
    expect(stockBarPct(2, 0)).toBe(100);
  });
  it("keeps a sale for a later retry when the cause is the connection or the service, not the sale", () => {
    for (const m of ["Failed to fetch", "Load failed", "402 Payment Required", "Service paused", "429 Too Many Requests"]) expect(isTransientSaleError(new Error(m))).toBe(true);
    for (const m of ["Credit limit exceeded: 20 Br remaining", "Invalid sale item"]) expect(isTransientSaleError(new Error(m))).toBe(false);
  });
});
