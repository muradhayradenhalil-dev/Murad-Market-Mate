import type { Lang } from "./i18n";

export type BusinessType = "retail" | "pharmacy" | "cafe" | "restaurant" | "other";
export const BUSINESS_TYPES: BusinessType[] = ["retail", "pharmacy", "cafe", "restaurant", "other"];

/** Suggested product categories per business type (saved as an Amharic / English pair; screens show one of the two through categoryLabel). */
export const PRESET_CATEGORIES: Record<BusinessType, string[]> = {
  retail: ["ምግብ ነክ / Groceries", "መጠጥ / Drinks", "የጽዳት እቃ / Cleaning", "የግል ንጽህና / Personal care", "እህል / Grains", "ዘይት / Oil"],
  pharmacy: ["መድኃኒት / Medicine", "ቪታሚን / Vitamins", "የሕፃናት / Baby care", "የቁስል እንክብካቤ / First aid", "የግል ንጽህና / Personal care", "የሕክምና መሣሪያ / Medical devices"],
  cafe: ["ቡና / Coffee", "ሻይ / Tea", "ጁስ / Juice", "ኬክ / Pastry", "ለስላሳ መጠጥ / Soft drinks", "ቁርስ / Breakfast"],
  restaurant: ["ቁርስ / Breakfast", "ምሳ / Lunch", "እራት / Dinner", "የጾም ምግብ / Fasting dishes", "ጥብስ / Grilled", "መጠጥ / Drinks"],
  other: ["እቃ / Goods", "አገልግሎት / Services", "ሌላ / Other"],
};

export function categorySuggestions(type: string | null | undefined, known: string[]): string[] {
  const preset = PRESET_CATEGORIES[(BUSINESS_TYPES as string[]).includes(type ?? "") ? (type as BusinessType) : "retail"];
  return [...new Set([...known, ...preset])];
}

/** A category in one language: a saved "Amharic / English" pair shows only the chosen side, anything else as it was typed. */
export function categoryLabel(category: string, lang: Lang) {
  const parts = category.split(" / ");
  const am = parts.filter((p) => /\p{Script=Ethiopic}/u.test(p));
  if (parts.length !== 2 || am.length !== 1) return category;
  return lang === "am" ? am[0]! : parts.find((p) => p !== am[0])!;
}

/** What to save for a typed or picked label, so one category stays one category in both languages. */
export function categoryValue(typed: string, known: string[], lang: Lang) {
  const text = typed.trim();
  return known.includes(text) ? text : known.find((k) => categoryLabel(k, lang) === text) ?? text;
}
