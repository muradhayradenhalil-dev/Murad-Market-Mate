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
