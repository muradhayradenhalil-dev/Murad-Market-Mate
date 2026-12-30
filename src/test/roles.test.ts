import { canSetLimits } from "@/lib/roles";
import { describe, expect, it } from "vitest";
import { bottomTabsFor } from "@/lib/nav";
import { canOpen, canSeeCosts, canUseMoney, homeFor, permissionLocked } from "@/lib/roles";
import { voiceToolAllowed } from "@/lib/voice-access";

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
 expect(canOpen("manager","/reports",{see_profit:false,see_credit:true,edit_stock:true,delete_records:true, record_credit: true, export_data: true})).toBe(false);
 expect(canOpen("manager","/reports",{see_profit:true,see_credit:true,edit_stock:true,delete_records:true, record_credit: true, export_data: true})).toBe(true);
 expect(canOpen("cashier","/credit",{see_profit:false,see_credit:false,edit_stock:false,delete_records:false, record_credit: false, export_data: false})).toBe(false);
});

describe("employee (cashier) limits match the database", () => {
  const paths = ["/dashboard", "/inventory", "/reorder", "/expenses", "/accounts", "/suppliers", "/equb", "/loans", "/reports", "/advisor", "/ventures", "/settings"];
  const all = { see_profit: true, see_credit: true, edit_stock: true, delete_records: true, record_credit: true, export_data: true };
  it("opens only Sales, Credit, the scan-to-sell page and the day closing, whatever switches are on", () => {
    for (const p of paths) expect(canOpen("cashier", p, all)).toBe(false);
    expect(canOpen("cashier", "/sales", all)).toBe(true);
    expect(canOpen("cashier", "/credit/abc", all)).toBe(true);
    expect(canOpen("cashier", "/scan", all)).toBe(true);
    expect(bottomTabsFor("cashier", all).map((n) => n.to)).toEqual(["/sales", "/credit", "/more"]);
  });
  it("has no account picker and no stock switch", () => {
    expect(canUseMoney("cashier")).toBe(false);
    expect(canUseMoney("manager")).toBe(true);
    expect(permissionLocked("cashier", "edit_stock")).toBe(true);
    expect(permissionLocked("manager", "edit_stock")).toBe(false);
    expect(canSeeCosts({ see_profit: false, see_credit: true, edit_stock: false, delete_records: true, record_credit: true, export_data: true })).toBe(false);
  });
  it("is offered only sales and credit voice tools", () => {
    const access = { sales: true, credit: true, stock: false, money: false, profit: false };
    for (const tool of ["propose_sale", "find_sales", "find_customers", "customer_details", "find_products", "confirm_operation"]) expect(voiceToolAllowed(tool, access)).toBe(true);
    for (const tool of ["propose_expense", "bank_activity", "propose_stock_in", "propose_new_product", "business_review", "made_up_tool"]) expect(voiceToolAllowed(tool, access)).toBe(false);
  });
});

it("only the owner opens the audit log", () => {
  expect(canOpen("owner", "/audit")).toBe(true);
  for (const role of ["manager", "cashier", "stock", "viewer"] as const) expect(canOpen(role, "/audit")).toBe(false);
});

it("lets only the owner and managers change credit limits and balances", () => {
  expect((["owner", "manager", "cashier", "stock", "viewer"] as const).filter(canSetLimits)).toEqual(["owner", "manager"]);
});
