import type { Lang } from "./i18n";

export const CURRENCIES = ["ETB", "USD", "EUR", "KES", "SAR", "AED"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DATE_FORMATS = ["text", "dmy", "ymd", "ethiopian"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
const SYMBOL: Record<Currency, { en: string; am: string }> = {
  ETB: { en: "Br", am: "ብር" }, USD: { en: "$", am: "ዶላር" }, EUR: { en: "€", am: "ዩሮ" }, KES: { en: "KSh", am: "ሽልንግ" }, SAR: { en: "SAR", am: "ሪያል" }, AED: { en: "AED", am: "ድርሃም" },
};

// The shop's own currency and date format, set once when the signed-in pages open. Amounts are only labelled, never converted.
let region: { currency: Currency; dateFormat: DateFormat } = { currency: "ETB", dateFormat: "text" };
export function setRegion(p: { currency?: string | null; date_format?: string | null } | null | undefined) {
  region = {
    currency: CURRENCIES.find((c) => c === p?.currency) ?? "ETB",
    dateFormat: DATE_FORMATS.find((f) => f === p?.date_format) ?? "text",
  };
}
export const currencyWord = (lang: Lang) => SYMBOL[region.currency][lang];

/** Wording that names Birr follows the chosen currency; Telebirr (ቴሌብር) keeps its name. */
export function withCurrency(text: string, lang: Lang) {
  if (region.currency === "ETB") return text;
  const word = SYMBOL[region.currency][lang];
  return lang === "am" ? text.replace(/(?<!\p{L})(በ|የ|ከ|ለ)?ብር(?!\p{L})/gu, (_, before: string | undefined) => `${before ?? ""}${word}`) : text.replace(/\(Br\)/g, `(${word})`).replace(/\bBirr\b/g, region.currency);
}

const amountText = (value: number, symbol: string) => {
  const n = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "−" : ""}${symbol} ${abs}`;
};
export const formatMoney = (value: number, lang: Lang) => amountText(value, currencyWord(lang));
/** Always Birr, for the app's own plan price. */
export const formatBirr = (value: number, lang: Lang) => amountText(value, SYMBOL.ETB[lang]);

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

export function formatDate(iso: string, lang: Lang, opts?: Intl.DateTimeFormatOptions, format: DateFormat = region.dateFormat) {
  const d = parseISODate(iso);
  // Short labels, such as the weekday under a chart, keep their own form.
  const whole = !opts || !("day" in opts && opts.day === undefined);
  const plain = iso.slice(0, 10);
  const noYear = !!opts && "year" in opts && opts.year === undefined;
  if (whole && format === "ymd") return noYear ? plain.slice(5) : plain;
  if (whole && format === "dmy") return plain.split("-").reverse().slice(0, noYear ? 2 : 3).join("/");
  try {
    const base = lang === "am" ? "am-ET" : "en-GB";
    const parts = new Intl.DateTimeFormat(format === "ethiopian" ? `${base}-u-ca-ethiopic` : base, {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      ...opts,
    });
    if (format !== "ethiopian") return parts.format(d);
    // The calendar's era name is left out: people write only the year.
    return parts.formatToParts(d).filter((p) => p.type !== "era").map((p) => p.value).join("").replace(/\s+/g, " ").replace(/[\s,]+$/, "").trim();
  } catch {
    return iso;
  }
}

/** A saved moment in Ethiopia's time, with its date in the shop's own format. */
export function formatDateTime(iso: string, lang: Lang) {
  const at = new Date(iso);
  const time = at.toLocaleTimeString(lang === "am" ? "am-ET" : "en-GB", { timeZone: "Africa/Addis_Ababa", timeStyle: "short" });
  return `${formatDate(shopDateISO(at), lang, { weekday: undefined })}, ${time}`;
}
