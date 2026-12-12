import { describe, expect, it } from "vitest";
import { categorySuggestions, PRESET_CATEGORIES } from "@/lib/business-presets";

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
