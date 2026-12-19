import { normalizeName } from "./customer-search";
import type { LedgerRow } from "./finance";

export type LedgerFilters = { q?: string; from?: string; to?: string };

/**
 * Narrows the ledger without touching the running balances, which always come from the
 * full account. Searching by item shows item rows only; a date range keeps payments too.
 */
export function filterLedger(rows: LedgerRow[], filters: LedgerFilters): LedgerRow[] {
  const q = normalizeName(filters.q ?? "");
  const { from, to } = filters;
  if (!q && !from && !to) return rows;
  return rows.filter((r) => {
    if (q && (r.kind !== "item" || !normalizeName(r.name).includes(q))) return false;
    if (from || to) {
      if (!r.date) return false;
      if (from && r.date < from) return false;
      if (to && r.date > to) return false;
    }
    return true;
  });
}

/** Purchases and payments among the rows shown. */
export function ledgerTotals(rows: LedgerRow[]) {
  let purchases = 0;
  let paid = 0;
  for (const r of rows) {
    if (r.kind === "item") purchases += r.amount;
    if (r.kind === "payment") paid -= r.amount;
  }
  return { purchases: Math.round(purchases * 100) / 100, paid: Math.round(paid * 100) / 100 };
}

/** The YYYY-MM month a from/to pair covers exactly, or "" when it is another range. */
export function monthOfRange(from: string | undefined, to: string | undefined) {
  if (!from || !to || from.slice(0, 7) !== to.slice(0, 7) || !from.endsWith("-01")) return "";
  const [y, m] = from.split("-").map(Number);
  const last = new Date(y ?? 1970, m ?? 1, 0).getDate();
  return Number(to.slice(8)) === last ? from.slice(0, 7) : "";
}
