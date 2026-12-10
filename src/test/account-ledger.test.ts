import { describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ rows: [] as { id: string; amount: number }[], ranges: [] as number[][], orders: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => {
    const query = {
      select: () => query,
      order: (column: string) => { mock.orders.push(column); return query; },
      range: (from: number, to: number) => {
        mock.ranges.push([from, to]);
        return Promise.resolve({ data: mock.rows.slice(from, to + 1), error: null });
      },
    };
    return query;
  } },
}));
import { accountTxnsQuery } from "@/lib/shop-data";

describe("complete account ledger", () => {
  it("includes older movements beyond the first 1000 rows in balance inputs", async () => {
    mock.rows = Array.from({ length: 2001 }, (_, id) => ({ id: String(id), amount: id === 2000 ? 300 : 1 }));
    mock.ranges = []; mock.orders = [];
    const query = accountTxnsQuery();
    if (typeof query.queryFn !== "function") throw new Error("Missing account query");
    const rows = await query.queryFn({} as Parameters<typeof query.queryFn>[0]);
    expect(rows).toHaveLength(2001);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(2300);
    expect(mock.ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(mock.orders).toEqual(Array.from({ length: 3 }, () => ["txn_date", "created_at", "id"]).flat());
  });
});