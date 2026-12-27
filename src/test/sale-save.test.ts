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
