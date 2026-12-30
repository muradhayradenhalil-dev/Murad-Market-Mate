import { describe, expect, it } from "vitest";
import { categoryLabel, categorySuggestions, categoryValue, BUSINESS_TYPES, PRESET_CATEGORIES } from "@/lib/business-presets";

describe("categorySuggestions", () => {
  it("keeps existing categories first and adds the café presets", () => {
    const r = categorySuggestions("cafe", ["Mine"]);
    expect(r[0]).toBe("Mine");
    expect(r).toContain(PRESET_CATEGORIES.cafe[0]);
  });
  it("falls back to retail for unknown types", () => {
    expect(categorySuggestions(null, [])).toEqual(PRESET_CATEGORIES.retail);
  });
});

describe("category language", () => {
  it("shows one language and saves the same category in both", () => {
    expect(categoryLabel("መጠጥ / Drinks", "am")).toBe("መጠጥ");
    expect(categoryLabel("መጠጥ / Drinks", "en")).toBe("Drinks");
    expect(categoryLabel("ቅመም ዘርፍ", "en")).toBe("ቅመም ዘርፍ");
    for (const lang of ["am", "en"] as const) expect(categoryValue(categoryLabel("መጠጥ / Drinks", lang), PRESET_CATEGORIES.retail, lang)).toBe("መጠጥ / Drinks");
    expect(categoryValue("Drinks", ["Drinks", "መጠጥ / Drinks"], "en")).toBe("Drinks");
    expect(categoryValue(" New ", PRESET_CATEGORIES.retail, "en")).toBe("New");
  });
  it("offers Pharmacy and Other", () => expect(BUSINESS_TYPES).toEqual(["retail", "pharmacy", "cafe", "restaurant", "other"]));
});
