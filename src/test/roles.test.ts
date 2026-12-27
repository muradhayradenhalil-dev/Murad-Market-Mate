import { describe, expect, it } from "vitest";
import { canOpen, homeFor } from "@/lib/roles";

describe("staff page access", () => {
  it("cashier sees only sales and credit", () => {
    expect(canOpen("cashier", "/sales")).toBe(true);
    expect(canOpen("cashier", "/credit")).toBe(true);
    expect(canOpen("cashier", "/accounts")).toBe(false);
    expect(canOpen("cashier", "/dashboard")).toBe(false);
    expect(homeFor("cashier")).toBe("/sales");
  });
  it("stock keeper sees only stock and suppliers", () => {
    expect(canOpen("stock", "/inventory")).toBe(true);
    expect(canOpen("stock", "/suppliers")).toBe(true);
    expect(canOpen("stock", "/expenses")).toBe(false);
  });
  it("only the owner opens settings", () => {
    expect(canOpen("manager", "/settings")).toBe(false);
    expect(canOpen("manager", "/accounts")).toBe(true);
    expect(canOpen("owner", "/settings")).toBe(true);
  });
});

it("viewer cannot open owner settings and ungranted profit pages stay hidden",()=>{
 expect(canOpen("viewer","/settings")).toBe(false);
 expect(canOpen("manager","/reports",{see_profit:false,see_credit:true,edit_stock:true,delete_records:true})).toBe(false);
 expect(canOpen("manager","/reports",{see_profit:true,see_credit:true,edit_stock:true,delete_records:true})).toBe(true);
 expect(canOpen("cashier","/credit",{see_profit:false,see_credit:false,edit_stock:false,delete_records:false})).toBe(false);
});
