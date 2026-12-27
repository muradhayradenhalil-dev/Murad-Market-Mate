import type { Lang } from "./i18n";

export function formatMoney(value: number, lang: Lang) {
  const n = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${n < 0 ? "−" : ""}${lang === "am" ? "ብር" : "Br"} ${abs}`;
}

/** yyyy-MM-dd for a local date. */
export function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseISODate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Today in the shop's own day (Ethiopia, UTC+3, no daylight saving), whatever the phone's clock zone is. */
export function shopDateISO(now: Date = new Date()) {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}

export function todayISO() {
  return shopDateISO();
}

export function addDays(iso: string, days: number) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const start = new Date(y ?? 1970, (m ?? 1) - 1, 1);
  const end = new Date(y ?? 1970, m ?? 1, 0);
  return { from: toISODate(start), to: toISODate(end) };
}

export function formatDate(iso: string, lang: Lang, opts?: Intl.DateTimeFormatOptions) {
  const d = parseISODate(iso);
  try {
    return new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      ...opts,
    }).format(d);
  } catch {
    return iso;
  }
}
