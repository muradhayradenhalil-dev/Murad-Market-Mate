export type BusinessType = "retail" | "pharmacy" | "cafe" | "restaurant";
export const BUSINESS_TYPES: BusinessType[] = ["retail", "pharmacy", "cafe", "restaurant"];

/** Suggested product categories per business type (English / Amharic pairs shown together). */
export const PRESET_CATEGORIES: Record<BusinessType, string[]> = {
  retail: ["ምግብ ነክ / Groceries", "መጠጥ / Drinks", "የጽዳት እቃ / Cleaning", "የግል ንጽህና / Personal care", "እህል / Grains", "ዘይት / Oil"],
  pharmacy: ["መድኃኒት / Medicine", "ቪታሚን / Vitamins", "የሕፃናት / Baby care", "የቁስል እንክብካቤ / First aid", "የግል ንጽህና / Personal care", "የሕክምና መሣሪያ / Medical devices"],
  cafe: ["ቡና / Coffee", "ሻይ / Tea", "ጁስ / Juice", "ኬክ / Pastry", "ለስላሳ መጠጥ / Soft drinks", "ቁርስ / Breakfast"],
  restaurant: ["ቁርስ / Breakfast", "ምሳ / Lunch", "እራት / Dinner", "የጾም ምግብ / Fasting dishes", "ጥብስ / Grilled", "መጠጥ / Drinks"],
};

export function categorySuggestions(type: string | null | undefined, known: string[]): string[] {
  const preset = PRESET_CATEGORIES[(BUSINESS_TYPES as string[]).includes(type ?? "") ? (type as BusinessType) : "retail"];
  return [...new Set([...known, ...preset])];
}
