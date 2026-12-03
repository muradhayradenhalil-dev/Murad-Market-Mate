import { describe, expect, it } from "vitest";
import { fetchAll, stockPageRange } from "@/lib/pagination";

describe("stock pagination", () => {
  it("requests exactly 50 stock rows per page without overlap", () => {
    expect(stockPageRange(0)).toEqual({ from: 0, to: 49 });
    expect(stockPageRange(1)).toEqual({ from: 50, to: 99 });
    expect(stockPageRange(2)).toEqual({ from: 100, to: 149 });
  });
  it("reads all 2001 records beyond the 1000-row request limit", async () => {
    const records = Array.from({ length: 2001 }, (_, id) => ({ id }));
    const ranges: number[][] = [];
    const result = await fetchAll<{ id: number }>((from, to) => {
      ranges.push([from, to]);
      return Promise.resolve({ data: records.slice(from, to + 1), error: null });
    });
    expect(result).toHaveLength(2001);
    expect(result[2000]?.id).toBe(2000);
    expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it("propagates failed pages rather than returning incomplete financial totals", async () => {
    await expect(fetchAll(() => Promise.resolve({ data: null, error: new Error("Page failed") }))).rejects.toThrow("Page failed");
  });
});