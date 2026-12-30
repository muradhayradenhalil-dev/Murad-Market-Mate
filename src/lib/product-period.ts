import { addDays } from "./format";

export type PeriodKey = "7" | "30" | "365" | "custom";
export type PeriodSearch = { period?: PeriodKey; from?: string; to?: string };
const KEYS: PeriodKey[] = ["7", "30", "365", "custom"];
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

export function periodSearch(search: Record<string, unknown>): PeriodSearch {
  const period = KEYS.find((k) => k === String(search["period"]));
  if (period !== "custom") return period ? { period } : {};
  const from = search["from"], to = search["to"];
  return { period, ...(isDate(from) ? { from } : {}), ...(isDate(to) ? { to } : {}) };
}

/** The chosen dates, never past today and never the wrong way round. 30 days when nothing is chosen. */
export function periodRange(s: PeriodSearch, today: string) {
  if (s.period !== "custom") return { from: addDays(today, 1 - Number(s.period ?? "30")), to: today };
  const to = s.to && s.to < today ? s.to : today;
  const from = s.from ?? addDays(to, -29);
  return { from: from > to ? to : from, to };
}
