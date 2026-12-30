import type { Lang } from "./i18n";

type Brand = { id: string; en: string; am: string; mark: string; test: RegExp };
/** Banks the app knows by name: short mark for the icon, and the name in both languages. */
export const BANKS: Brand[] = [
  { id: "cbe", en: "Commercial Bank", am: "ንግድ ባንክ", mark: "CBE", test: /commercial|\bcbe\b|ንግድ/i },
  { id: "boa", en: "Bank of Abyssinia", am: "አቢሲንያ ባንክ", mark: "BoA", test: /abyssinia|\bboa\b|አቢሲ[ንኒ]/i },
  { id: "awash", en: "Awash Bank", am: "አዋሽ ባንክ", mark: "AWB", test: /awash|አዋሽ/i },
  { id: "dashen", en: "Dashen Bank", am: "ዳሸን ባንክ", mark: "DB", test: /dashen|ዳሸን/i },
];
export const TELEBIRR: Brand = { id: "telebirr", en: "Telebirr", am: "ቴሌብር", mark: "TB", test: /telebirr|ቴሌ\s?ብር/i };

type AccountLike = { kind: string; nickname?: string | null };
export function accountBrand(a: AccountLike): Brand | null {
  if (a.kind === "telebirr") return TELEBIRR;
  return a.kind === "bank" && a.nickname ? (BANKS.find((b) => b.test.test(a.nickname!)) ?? null) : null;
}

/** The nickname; a bank saved under its usual name is shown in the reader's language. Empty when nothing was entered. */
export function accountName(a: AccountLike, lang: Lang): string {
  const nick = a.nickname?.trim() ?? "";
  const b = accountBrand(a);
  if (b && (!nick || [b.en, b.am].some((n) => n.toLowerCase() === nick.toLowerCase()))) return b[lang];
  return nick;
}
