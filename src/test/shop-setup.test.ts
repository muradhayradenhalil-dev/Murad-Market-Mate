import { describe, expect, it } from "vitest";
import { messageShopName } from "@/lib/customer-messages";
import { importProblem, rowsFromCells, textCells } from "@/lib/product-import";
import { canOpen } from "@/lib/roles";
import { nextStep, opensSetup, setupProgress } from "@/lib/shop-setup";

describe("guided setup", () => {
  it("opens for a new owner, not after finishing or skipping, and never for staff", () => {
    expect(opensSetup("owner", null)).toBe(true);
    expect(opensSetup("owner", { setup_finished_at: null })).toBe(true);
    expect(opensSetup("owner", { setup_finished_at: "2026-12-30T00:00:00Z" })).toBe(false);
    expect(opensSetup("cashier", null)).toBe(false);
    for (const role of ["manager", "cashier", "stock", "viewer"] as const) expect(canOpen(role, "/setup")).toBe(false);
  });
  it("counts what the shop really has; sample products do not finish the products step", () => {
    const p = setupProgress({ profile: { business_type_chosen: true, store_name: " " }, accounts: 1, products: 6, sampleProducts: 6, staff: 0 });
    expect(p).toEqual({ business: true, shop: false, accounts: true, products: false, staff: false });
  });
  it("ends after the staff step", () => {
    expect(nextStep("business")).toBe("shop");
    expect(nextStep("staff")).toBe("done");
  });
});

describe("product list import", () => {
  const read = (text: string) => rowsFromCells(textCells(text)).map(({ key: _key, ...r }) => r);
  it("reads a plain list in the default order", () => {
    expect(read("Sugar, 110, 95, 50, kg\nSoap, 35")).toEqual([
      { name: "Sugar", price: "110", cost: "95", quantity: "50", unit: "kg", barcode: "" },
      { name: "Soap", price: "35", cost: "", quantity: "", unit: "piece", barcode: "" },
    ]);
  });
  it("follows headings in any order, in English or Amharic", () => {
    const row = { name: "Sugar", price: "1100", cost: "950.5", quantity: "3", unit: "kg", barcode: "123" };
    expect(read('Barcode\tUnit cost\tProduct name\tUnit price\tStock\tUnit\n123\t950.50\tSugar\t"1,100 Br"\t3\tKG')).toEqual([row]);
    expect(read("ስም;የግዢ ዋጋ;የመሸጫ ዋጋ;ብዛት;መለኪያ\nስኳር;95;110;2.5;ኪሎ")).toEqual([{ name: "ስኳር", price: "110", cost: "95", quantity: "2.5", unit: "kg", barcode: "" }]);
  });
  it("reads lines typed with spaces", () => {
    expect(read("Water 2L 40\nTea leaves 40 32")).toMatchObject([{ name: "Water 2L", price: "40" }, { name: "Tea leaves", price: "40", cost: "32" }]);
  });
  it("holds back rows without a name or a price above zero, or with negative numbers", () => {
    const row = { key: 1, name: "Sugar", unit: "kg" as const, price: "110", cost: "", quantity: "", barcode: "" };
    expect(importProblem(row)).toBeNull();
    expect(importProblem({ ...row, name: " " })).toBe("name");
    for (const price of ["", "0", "-5", "abc"]) expect(importProblem({ ...row, price })).toBe("price");
    expect(importProblem({ ...row, quantity: "-1" })).toBe("number");
  });
});

it("a shop's messages use its own Amharic name, never another shop's", () => {
  expect(messageShopName({ message_shop_name: "ሙራድ ሾፕ", store_name: "Murad Shop" })).toBe("ሙራድ ሾፕ");
  expect(messageShopName({ message_shop_name: null, store_name: "አበበ ፋርማሲ" })).toBe("አበበ ፋርማሲ");
  expect(messageShopName({ message_shop_name: null, store_name: "Abebe Pharmacy" })).toBe("ሱቃችን");
});
