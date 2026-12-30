import { customerBalances, itemsCost, itemsRevenue, round2 } from "./finance";

export const EXPORT_PARTS = ["sales", "expenses", "stock", "balances"] as const;
export type ExportPart = (typeof EXPORT_PARTS)[number];

type Num = number | string;
type Cell = { value: string | number; type?: NumberConstructor | StringConstructor; fontWeight?: "bold"; format?: string } | null;
export type ExportSheet = { sheet: string; data: Cell[][]; columns: { width: number }[]; stickyRowsCount: number };
type Column<R> = { title: string; width: number; get: (r: R) => string | number | null | undefined; kind?: "money" | "number"; sum?: boolean };

const cell = (value: string | number | null | undefined, kind?: "money" | "number", strong = false): Cell => {
  if (value == null || value === "") return null;
  const weight = strong ? { fontWeight: "bold" as const } : {};
  // Text stays text: a phone number or a name starting with "=" must never turn into a number or a formula.
  return kind ? { value: Number(value), type: Number, ...(kind === "money" ? { format: "#,##0.00" } : {}), ...weight } : { value: String(value), type: String, ...weight };
};

/** One sheet: bold titles, one row per record, and a total under the money columns that can be added up. */
function table<R>(sheet: string, totalLabel: string, columns: Column<R>[], rows: R[]): ExportSheet {
  const total = columns.map((c, i) => (c.sum ? cell(round2(rows.reduce((s, r) => s + (Number(c.get(r)) || 0), 0)), "money", true) : i === 0 ? cell(totalLabel, undefined, true) : null));
  return {
    sheet,
    data: [columns.map((c) => cell(c.title, undefined, true)), ...rows.map((r) => columns.map((c) => cell(c.get(r), c.kind))), total],
    columns: columns.map((c) => ({ width: c.width })),
    stickyRowsCount: 1,
  };
}

type Item = { item_name: string; quantity: Num; quantity_precise?: Num | null; line_total_birr?: Num | null; unit: string | null; unit_price: Num; unit_cost: Num };
type Sale = { sale_date: string; created_at: string; payment_method: string; customer_id: string | null; note: string | null; customers: { name: string } | null; sale_items: Item[] };
type Labels = Record<"date" | "item" | "quantity" | "unit" | "unitPrice" | "unitCost" | "lineTotal" | "cost" | "profit" | "paymentMethod" | "customer" | "note" | "total" | "category" | "description" | "amount" | "account" | "name" | "inStock" | "stockValue" | "lowStockAt" | "expiry" | "barcode" | "phone" | "purchases" | "paid" | "correction" | "balance" | "advance" | "limit", string>;
export type ExportText = { labels: Labels; sheets: Record<ExportPart, string>; method: (m: string) => string; unit: (u: string) => string; category: (c: string) => string; productCategory: (c: string) => string };

/** One row per item sold, oldest first. Purchase cost and profit appear only for people allowed to see them. */
export function salesSheet(sales: Sale[], text: ExportText, costs: boolean): ExportSheet {
  const l = text.labels;
  const rows = [...sales].sort((a, b) => a.sale_date.localeCompare(b.sale_date) || a.created_at.localeCompare(b.created_at)).flatMap((s) => s.sale_items.map((i) => ({ s, i })));
  return table(text.sheets.sales, l.total, [
    { title: l.date, width: 12, get: (r) => r.s.sale_date },
    { title: l.item, width: 28, get: (r) => r.i.item_name },
    { title: l.quantity, width: 10, get: (r) => r.i.quantity_precise ?? r.i.quantity, kind: "number" },
    { title: l.unit, width: 9, get: (r) => (r.i.unit ? text.unit(r.i.unit) : null) },
    { title: l.unitPrice, width: 13, get: (r) => r.i.unit_price, kind: "money" },
    { title: l.lineTotal, width: 14, get: (r) => itemsRevenue([r.i]), kind: "money", sum: true },
    ...(costs ? ([
      { title: l.cost, width: 14, get: (r) => itemsCost([r.i]), kind: "money", sum: true },
      { title: l.profit, width: 14, get: (r) => round2(itemsRevenue([r.i]) - itemsCost([r.i])), kind: "money", sum: true },
    ] satisfies Column<{ s: Sale; i: Item }>[]) : []),
    { title: l.paymentMethod, width: 15, get: (r) => text.method(r.s.payment_method) },
    { title: l.customer, width: 24, get: (r) => r.s.customers?.name },
    { title: l.note, width: 24, get: (r) => r.s.note },
  ], rows);
}

type Expense = { expense_date: string; created_at: string; category: string; description: string | null; amount: Num; method: string; account_id: string | null };
export function expensesSheet(expenses: Expense[], accounts: { id: string; name: string }[], text: ExportText): ExportSheet {
  const l = text.labels;
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  return table(text.sheets.expenses, l.total, [
    { title: l.date, width: 12, get: (e) => e.expense_date },
    { title: l.category, width: 22, get: (e) => text.category(e.category) },
    { title: l.description, width: 32, get: (e) => e.description },
    { title: l.amount, width: 14, get: (e) => e.amount, kind: "money", sum: true },
    { title: l.paymentMethod, width: 15, get: (e) => text.method(e.method) },
    { title: l.account, width: 30, get: (e) => (e.account_id ? names.get(e.account_id) : null) },
  ], [...expenses].sort((a, b) => a.expense_date.localeCompare(b.expense_date) || a.created_at.localeCompare(b.created_at)));
}

type Product = { name: string; category: string | null; unit: string; stock: Num; unit_price: Num; unit_cost: Num; low_stock_alert: Num; expiry_date: string | null; barcode: string | null };
export function stockSheet(products: Product[], text: ExportText, costs: boolean): ExportSheet {
  const l = text.labels;
  return table(text.sheets.stock, l.total, [
    { title: l.name, width: 28, get: (p) => p.name },
    { title: l.category, width: 20, get: (p) => (p.category ? text.productCategory(p.category) : null) },
    { title: l.inStock, width: 11, get: (p) => p.stock, kind: "number" },
    { title: l.unit, width: 9, get: (p) => text.unit(p.unit) },
    { title: l.unitPrice, width: 13, get: (p) => p.unit_price, kind: "money" },
    ...(costs ? ([
      { title: l.unitCost, width: 13, get: (p) => p.unit_cost, kind: "money" },
      // Stock below zero is a counting gap, not goods worth less than nothing.
      { title: l.stockValue, width: 18, get: (p) => round2(Math.max(0, Number(p.stock)) * Number(p.unit_cost)), kind: "money", sum: true },
    ] satisfies Column<Product>[]) : []),
    { title: l.lowStockAt, width: 16, get: (p) => p.low_stock_alert, kind: "number" },
    { title: l.expiry, width: 13, get: (p) => p.expiry_date },
    { title: l.barcode, width: 18, get: (p) => p.barcode },
  ], products);
}

type Customer = { id: string; name: string; phone: string | null; archived: boolean; credit_limit: Num | null; balance_adjustment: Num | null };
/** What each customer owes today, highest first. An archived customer stays listed while a balance remains. */
export function balancesSheet(customers: Customer[], creditSales: Sale[], payments: { customer_id: string; amount: Num }[], text: ExportText): ExportSheet {
  const l = text.labels;
  const b = customerBalances(customers.map((c) => c.id), creditSales, payments as Parameters<typeof customerBalances>[2], customers);
  const rows = customers.map((c) => ({ c, b: b[c.id]! })).filter((r) => !r.c.archived || r.b.balance !== 0).sort((x, y) => y.b.balance - x.b.balance || x.c.name.localeCompare(y.c.name));
  return table(text.sheets.balances, l.total, [
    { title: l.name, width: 28, get: (r) => r.c.name },
    { title: l.phone, width: 17, get: (r) => r.c.phone },
    { title: l.purchases, width: 16, get: (r) => r.b.creditTotal, kind: "money", sum: true },
    { title: l.paid, width: 14, get: (r) => r.b.paid, kind: "money", sum: true },
    { title: l.correction, width: 18, get: (r) => Number(r.c.balance_adjustment ?? 0), kind: "money", sum: true },
    { title: l.balance, width: 16, get: (r) => Math.max(0, r.b.balance), kind: "money", sum: true },
    // Kept apart, so one customer's advance never hides what the others owe.
    { title: l.advance, width: 16, get: (r) => (r.b.balance < 0 ? -r.b.balance : null), kind: "money", sum: true },
    { title: l.limit, width: 13, get: (r) => r.c.credit_limit, kind: "money" },
  ], rows);
}

/** Builds the Excel file in the browser. The spreadsheet writer loads only when an export is asked for. */
export async function buildExportXlsx(sheets: ExportSheet[]): Promise<Blob> {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  return writeExcelFile(sheets as never).toBlob();
}
