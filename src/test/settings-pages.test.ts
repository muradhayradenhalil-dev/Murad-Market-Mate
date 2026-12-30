import { describe, expect, it } from "vitest";
import { reminderQueue } from "@/lib/bulk-reminders";
import { filterCustomers } from "@/lib/customer-filters";
import { customerSaleReceipt } from "@/lib/customer-sale-output";
import { normalizePhone, validPhone } from "@/lib/phone";
import { ASSIGNABLE_ROLES, permissionLocked, rolePermissions } from "@/lib/roles";
import { SETTINGS_GROUPS, SETTINGS_PAGES } from "@/lib/settings-pages";

describe("Settings pages", () => {
  it("lists the five shop pages in the owner's order, and every page once", () => {
    expect(SETTINGS_GROUPS[0]?.pages).toEqual(["shop", "payment", "customers", "messages", "staff"]);
    expect(SETTINGS_GROUPS.flatMap((g) => g.pages)).toEqual([...SETTINGS_PAGES]);
  });
  it("saves phone numbers in one format", () => {
    for (const p of ["0912345678", "912345678", "+251 91 234 5678", "251912345678", "00251912345678"]) expect(normalizePhone(p)).toBe("+251912345678");
    expect(normalizePhone("  ")).toBeNull();
    expect(validPhone("")).toBe(true);
    expect(validPhone("09123")).toBe(false);
    expect(validPhone("+254712345678")).toBe(true);
  });
  it("filters customers: overdue, near limit, highest balance, archived", () => {
    const row = (id: string, balance: number, credit_limit: number | null, overdue = false, archived = false) => ({ customer: { id, name: id, phone: null, credit_limit, archived }, balance, overdue });
    const rows = [row("b", 850, 1000), row("a", 100, 1000, true), row("c", 5000, null), row("d", 0, 500), row("z", 900, 900, true, true), row("e", 1200, 1000)];
    const ids = (f: Parameters<typeof filterCustomers>[1], q = "") => filterCustomers(rows, f, q).map((r) => r.customer.id);
    expect(ids("all")).toEqual(["a", "b", "c", "d", "e"]);
    expect(ids("overdue")).toEqual(["a"]);
    expect(ids("near")).toEqual(["e", "b"]);
    expect(ids("highest")).toEqual(["c", "e", "b", "a"]);
    expect(ids("archived")).toEqual(["z"]);
  });
  it("offers only Manager and Cashier, and never unlocks profit or stock for a cashier", () => {
    expect([...ASSIGNABLE_ROLES]).toEqual(["manager", "cashier"]);
    expect(rolePermissions("cashier", { see_profit: true, edit_stock: true, see_credit: true, record_credit: false, export_data: true, delete_records: true })).toEqual({ see_profit: false, edit_stock: false, see_credit: true, record_credit: false, export_data: true, delete_records: true });
    expect(rolePermissions("manager")).toMatchObject({ see_profit: false, record_credit: true, export_data: true });
    expect(rolePermissions("cashier")).toMatchObject({ record_credit: true, export_data: false });
    expect(permissionLocked("manager", "record_credit")).toBe(false);
  });
  it("reminds each overdue customer with a phone once, largest balance first", () => {
    const row = (id: string, balance: number, phone: string | null, overdue = true, paused = false) => ({ customer: { id, phone, archived: false }, balance, overdue, paused });
    const rows = [row("a", 10, "+251911111111"), row("b", 90, "+251911111112"), row("c", 50, null), row("d", 70, "+251911111113", false), row("e", 80, "+251911111114", true, true)];
    const q = reminderQueue(rows, ["b"]);
    expect(q.all.map((r) => r.customer.id)).toEqual(["b", "a"]);
    expect(q.left.map((r) => r.customer.id)).toEqual(["a"]);
    expect(q.noPhone.map((r) => r.customer.id)).toEqual(["c"]);
    expect(q.paused.map((r) => r.customer.id)).toEqual(["e"]);
  });
  it("prints the owner's receipt header and footer", () => {
    const sale = { id: "s", created_at: "2026-12-19T19:00:00Z", sale_date: "2026-12-19", customer_id: null, payment_method: "cash", sale_items: [{ id: "i", created_at: "", item_name: "ሻማ", quantity: 1, unit_price: 30, unit_cost: 25 }] };
    const r = customerSaleReceipt(sale, "ሱቅ", { receipt_header: "ቦሌ\n\nከቀኑ 2 ሰዓት", receipt_footer: "በድጋሚ ይምጡ" });
    expect(r.contact).toEqual(["ቦሌ", "ከቀኑ 2 ሰዓት"]);
    expect(r.footer).toBe("በድጋሚ ይምጡ");
  });
});
