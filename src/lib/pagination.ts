export const STOCK_PAGE_SIZE = 50;
export function stockPageRange(page: number) {
  const start = Math.max(0, Math.floor(page)) * STOCK_PAGE_SIZE;
  return { from: start, to: start + STOCK_PAGE_SIZE - 1 };
}

/** Stable ordering is the caller's responsibility. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size) return out;
  }
}