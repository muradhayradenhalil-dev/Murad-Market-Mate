import { describe, expect, it } from "vitest";
import { supplierBalances } from "@/lib/finance";

describe("supplierBalances", () => {
  it("owed = deliveries minus payments, per supplier", () => {
    const b = supplierBalances([
      { supplier_id: "a", kind: "delivery", amount: 5000 },
      { supplier_id: "a", kind: "payment", amount: "1200.50" },
      { supplier_id: "a", kind: "delivery", amount: 300 },
      { supplier_id: "b", kind: "payment", amount: 100 },
    ]);
    expect(b.get("a")).toEqual({ delivered: 5300, paid: 1200.5, balance: 4099.5 });
    expect(b.get("b")?.balance).toBe(-100);
  });
});
