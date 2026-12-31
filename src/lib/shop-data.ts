import { failureKind, withStatus } from "./failure";
import { getTrouble } from "./system-status";
import type { DayState } from "./day-closing";
import { spreadExpenses } from "./finance";
import { addDays } from "./format";
import type { ProductDay, ProductTotals } from "./finance";
import type { ImportRow } from "./product-import";
import { saveSale } from "./sale-save";
import { setupProgress } from "./shop-setup";
import { fetchAll, STOCK_PAGE_SIZE, stockPageRange } from "./pagination";
export { fetchAll, STOCK_PAGE_SIZE } from "./pagination";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
export type Customer = Tables["customers"]["Row"];
export type SaleItem = Tables["sale_items"]["Row"];
export type DebtPayment = Tables["debt_payments"]["Row"];
export type Expense = Tables["expenses"]["Row"];
export type Product = Tables["products"]["Row"];
export type ProductUnit = "kg" | "g" | "piece" | "liter";
export const PRODUCT_UNITS: ProductUnit[] = ["kg", "g", "piece", "liter"];
export type SaleWithItems = Tables["sales"]["Row"] & {
  sale_items: SaleItem[];
  customers: { name: string } | null;
};

const SALE_SELECT = "*, sale_items:sale_items_read(*), customers(name)";

export const salesRangeQuery = (from: string, to: string) => queryOptions({
  queryKey: ["sales", from, to],
  queryFn: () => fetchAll<SaleWithItems>((a, b) => supabase.from("sales").select(SALE_SELECT).gte("sale_date", from).lte("sale_date", to).order("created_at", { ascending: false }).order("id").range(a, b)),
});
export const creditSalesQuery = () => queryOptions({
  queryKey: ["sales", "credit"],
  queryFn: () => fetchAll<SaleWithItems>((a, b) => supabase.from("sales").select(SALE_SELECT).eq("payment_method", "credit").order("sale_date", { ascending: false }).order("id").range(a, b)),
});
export const customersQuery = () => queryOptions({
  queryKey: ["customers"],
  queryFn: () => fetchAll<Customer>((a, b) => supabase.from("customers").select("*").order("name").order("id").range(a, b)),
});
export const paymentsQuery = () => queryOptions({
  queryKey: ["debt_payments", "all"],
  queryFn: () => fetchAll<DebtPayment>((a, b) => supabase.from("debt_payments").select("*").order("paid_on", { ascending: false }).order("id").range(a, b)),
});
export const paymentsRangeQuery = (from: string, to: string) => queryOptions({
  queryKey: ["debt_payments", from, to],
  queryFn: () => fetchAll<DebtPayment>((a, b) => supabase.from("debt_payments").select("*").gte("paid_on", from).lte("paid_on", to).order("id").range(a, b)),
});
export const expensesRangeQuery = (from: string, to: string) => queryOptions({
  queryKey: ["expenses", from, to],
  queryFn: () => fetchAll<Expense>((a, b) => supabase.from("expenses").select("*").gte("expense_date", from).lte("expense_date", to).order("expense_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(a, b)),
});

/** Expenses for profit: the days' own entries and earlier ones that still cover them, each cut to its share of the days. */
export const spreadExpensesQuery = (from: string, to: string) => queryOptions({
  queryKey: ["expenses", from, to, "spread"],
  queryFn: async () => {
    const early = addDays(from, -3660);
    const rows = await fetchAll<Expense>((a, b) => supabase.from("expenses").select("*").gte("expense_date", early).lte("expense_date", to).or(`expense_date.gte.${from},spread_days.gt.1`).order("expense_date", { ascending: false }).order("id").range(a, b));
    return spreadExpenses(rows, from, to);
  },
});

export type NewSaleItem = {
  id?: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  product_id?: string | null;
  unit?: string | null;
  amount_birr?: number;
  units_per_bulk?: number;
  line_total_birr?: number;
};

export async function createSale(input: {
  sale_date: string;
  payment_method: string;
  customer_id: string | null;
  note: string | null;
  items: NewSaleItem[];
  account_id?: string | null;
  sale_id?: string;
  request_id?: string;
}) {
  return saveSale(supabase, input);
}

export async function updateCreditDebtItem(itemId: string, itemName: string, unitPrice: number) {
  const { error } = await supabase.rpc("update_credit_debt_item", {
    p_item_id: itemId,
    p_item_name: itemName,
    p_unit_price: unitPrice,
  });
  if (error) throw error;
}

/** Owner or manager: the money from this employee-recorded payment really arrived. */
export async function confirmPayment(id: string) {
  const { data, error } = await supabase.from("debt_payments").update({ needs_check: false }).eq("id", id).select("needs_check");
  if (error) throw error;
  if (data.length !== 1 || data[0]?.needs_check) throw new Error("not allowed");
}

/** Owner only: this loan, recorded by someone else, was really given. Only now does it leave the account. */
export async function confirmLoan(id: string) {
  const { data, error } = await supabase.from("personal_loans").update({ needs_check: false }).eq("id", id).select("needs_check");
  if (error) throw error;
  if (data.length !== 1 || data[0]?.needs_check) throw new Error("not allowed");
}

type InstallmentFields = { installment_amount?: number | null; installment_frequency?: string | null; installment_start?: string | null };
export async function createCustomer(input: { name: string; phone?: string | null; note?: string | null; credit_limit?: number | null; credit_due_on?: string | null; title?: string | null } & InstallmentFields) {
  const { data, error } = await supabase
    .from("customers")
    .insert({ name: input.name, phone: input.phone ?? null, note: input.note ?? null, credit_limit: input.credit_limit ?? null, credit_due_on: input.credit_due_on ?? null, title: input.title ?? null, installment_amount: input.installment_amount ?? null, installment_frequency: input.installment_frequency ?? null, installment_start: input.installment_start ?? null })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteRow(table: "payment_promises" | "sales" | "expenses" | "debt_payments" | "customers" | "products" | "suppliers" | "supplier_entries" | "shop_members" | "equb_groups" | "equb_entries" | "personal_loans" | "loan_repayments" | "ventures" | "profit_box_entries", id: string) {
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw error;
}

export const productsQuery = () =>
  queryOptions({
    queryKey: ["products"],
    queryFn: async () => {
      return fetchAll<Product>((from, to) => supabase.from("products_read" as "products").select("*").order("name").range(from, to));
    },
  });

/** Splits typed spoken names on commas or ፣, trims, drops blanks and repeats. */
export function parseAliases(text: string): string[] {
  return [...new Set(text.split(/[,،፣;\n]/).map((s) => s.trim()).filter(Boolean))].slice(0, 20);
}

export async function saveProduct(input: {
  id?: string;
  name: string;
  unit: ProductUnit;
  unit_price: number;
  unit_cost: number;
  low_stock_alert: number;
  starting_stock?: number;
  bulk_unit_name?: string | null;
  units_per_bulk?: number | null;
  category?: string | null;
  barcode?: string | null;
  aliases?: string[];
}) {
  const fields = {
    bulk_unit_name: input.bulk_unit_name ?? null,
    units_per_bulk: input.units_per_bulk ?? null,
    name: input.name,
    category: input.category?.trim() || null,
    barcode: input.barcode?.trim() || null,
    ...(input.aliases ? { aliases: parseAliases(input.aliases.join(",")) } : {}),
    unit: input.unit,
    unit_price: input.unit_price,
    unit_cost: input.unit_cost,
    low_stock_alert: input.low_stock_alert,
  };
  if (input.id) {
    const { error } = await supabase.from("products").update(fields).eq("id", input.id);
    if (error) throw error;
    return null;
  }
  const { data, error } = await supabase.from("products").insert(fields).select("id, name, unit, unit_price, stock").single();
  if (error) throw error;
  if (input.starting_stock && input.starting_stock > 0) {
    await addStock(data.id, input.starting_stock, input.unit_cost, null);
  }
  return data;
}

export async function setCreditLimit(customerId: string, limit: number | null) {
  const { error } = await supabase.from("customers").update({ credit_limit: limit }).eq("id", customerId);
  if (error) throw error;
}

export async function addStock(
  productId: string,
  quantity: number,
  unitCost: number | null,
  note: string | null,
  extra: { moved_on?: string | null; expiry_date?: string | null; bulk_qty?: number | null; bulk_price?: number | null } = {},
) {
  const { error } = await supabase.from("stock_movements").insert({
    product_id: productId,
    kind: "in",
    quantity,
    unit_cost: unitCost,
    note,
    expiry_date: extra.expiry_date ?? null,
    bulk_qty: extra.bulk_qty ?? null,
    bulk_price: extra.bulk_price ?? null,
    ...(extra.moved_on ? { moved_on: extra.moved_on } : {}),
  });
  if (error) throw error;
  if (extra.expiry_date) {
    // Product shows the nearest expiry among stock still on hand: earlier date wins unless stock had run out.
    const { data: p } = await supabase.from("products").select("expiry_date, stock").eq("id", productId).single();
    const keepOld = p?.expiry_date && Number(p.stock) - quantity > 0 && p.expiry_date < extra.expiry_date;
    if (!keepOld) await supabase.from("products").update({ expiry_date: extra.expiry_date }).eq("id", productId);
  }
  if (unitCost != null && unitCost > 0) {
    const { error: e2 } = await supabase.from("products").update({ unit_cost: unitCost }).eq("id", productId);
    if (e2) throw e2;
  }
}

export type MoneyAccount = Tables["money_accounts"]["Row"];
export type AccountTxn = Tables["account_transactions"]["Row"];
export type AccountKind = "bank" | "telebirr" | "cash" | "card";
export const ACCOUNT_KINDS: AccountKind[] = ["bank", "telebirr", "cash", "card"];

/** The account as people know it: "Commercial Bank · 1000217813585", or just the number without a nickname. */
export const accountLabel = (a: { name: string; nickname?: string | null }) => (a.nickname?.trim() ? `${a.nickname.trim()} · ${a.name}` : a.name);
/** Accounts ready to show: `name` holds the nickname and number, `number` the saved number alone. */
export const moneyAccountsQuery = () =>
  queryOptions({
    queryKey: ["money_accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("money_accounts").select("*").order("created_at");
      if (error) throw error;
      return data.map((a) => ({ ...a, number: a.name, name: accountLabel(a) }));
    },
  });
export type MoneyAccountRow = Tables["money_accounts"]["Row"] & { number: string };
export async function updateAccountDetails(id: string, fields: { nickname: string | null; name: string; show_on_statement: boolean }) {
  const { data, error } = await supabase.from("money_accounts").update(fields).eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("not allowed");
}
/** The accounts printed on customer statements; readable by everyone who may send one, without balances. */
export const statementAccountsQuery = () =>
  queryOptions({
    queryKey: ["statement_accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("statement_accounts");
      if (error) throw error;
      return data as { kind: string; nickname: string | null; number: string }[];
    },
  });
export async function setCustomerArchived(id: string, archived: boolean) {
  const { error } = await supabase.from("customers").update({ archived }).eq("id", id);
  if (error) throw error;
}

export const accountTxnsQuery = () =>
  queryOptions({
    queryKey: ["account_transactions"],
    queryFn: () => fetchAll<AccountTxn>((from, to) => supabase
        .from("account_transactions")
        .select("*")
        .order("txn_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)),
  });

/** One day's movements with the record each came from, newest first. */
export type DayMovement = AccountTxn & {
  sales: { customers: { name: string } | null; sale_items: { item_name: string | null }[] } | null;
  debt_payments: { id: string; user_id: string; amount: number; paid_on: string; method: string; proof_path: string | null; note: string | null; customer_id: string; customers: { name: string } | null } | null;
  supplier_entries: { note: string | null; suppliers: { name: string } | null } | null;
  equb_entries: { kind: string; note: string | null; equb_groups: { name: string } | null } | null;
  expenses: { id: string; user_id: string; amount: number; expense_date: string; method: string; proof_path: string | null; category: string; description: string | null } | null;
  personal_loans: { borrower_name: string; note: string | null } | null;
  loan_repayments: { note: string | null; personal_loans: { borrower_name: string } | null } | null;
  account_transfers: { from_account_id: string; to_account_id: string; note: string | null } | null;
};
export const accountDayQuery = (day: string) => queryOptions({
  queryKey: ["account_day", day],
  queryFn: () => fetchAll<DayMovement>((a, b) => supabase
    .from("account_transactions")
    .select("*, sales(customers(name), sale_items:sale_items_read(item_name)), debt_payments(id, user_id, amount, paid_on, method, proof_path, note, customer_id, customers(name)), supplier_entries(note, suppliers(name)), equb_entries(kind, note, equb_groups(name)), expenses(id, user_id, amount, expense_date, method, proof_path, category, description), personal_loans(borrower_name, note), loan_repayments(note, personal_loans(borrower_name)), account_transfers(from_account_id, to_account_id, note)" as "*")
    .eq("txn_date", day).order("created_at", { ascending: false }).order("id").range(a, b) as unknown as PromiseLike<{ data: DayMovement[] | null; error: Error | null }>),
});
export async function addTransfer(input: { from_account_id: string; to_account_id: string; amount: number; transfer_date: string; note: string | null }) {
  const { error } = await supabase.from("account_transfers").insert(input);
  if (error) throw error;
}
export async function deleteMovement(x: Pick<AccountTxn, "id" | "transfer_id">) {
  const { data, error } = x.transfer_id
    ? await supabase.from("account_transfers").delete().eq("id", x.transfer_id).select("id")
    : await supabase.from("account_transactions").delete().eq("id", x.id).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("not allowed");
}
export const accountChecksQuery = (day: string) => queryOptions({
  queryKey: ["account_checks", day],
  queryFn: async () => {
    const { data, error } = await supabase.from("account_checks").select("*").eq("check_date", day).order("id");
    if (error) throw error;
    return data;
  },
});
export async function saveAccountCheck(input: { account_id: string; check_date: string; real_balance: number }) {
  const { error } = await supabase.from("account_checks").upsert(input, { onConflict: "account_id,check_date" });
  if (error) throw error;
}

export async function updateCustomer(id: string, fields: { name: string; phone: string | null; credit_limit: number | null; note?: string | null; credit_due_on?: string | null; title?: string | null } & InstallmentFields) {
  const { error } = await supabase.from("customers").update(fields).eq("id", id);
  if (error) throw error;
}
export async function setCustomerTitle(id: string, title: string | null) {
  const { error } = await supabase.from("customers").update({ title }).eq("id", id);
  if (error) throw error;
}

const BACKUP_TABLES = [
  "customers",
  "sales",
  "sale_items",
  "debt_payments",
  "payment_allocations",
  "payment_promises",
  "expenses",
  "products",
  "stock_movements",
  "money_accounts",
  "account_transfers",
  "account_transactions",
  "account_checks",
  "day_closings",
  "payment_sms",
  "suppliers",
  "supplier_entries",
  "personal_loans",
  "loan_repayments",
  "equb_groups",
  "equb_entries",
  "fixed_expenses",
  "recurring_rules",
  "recurring_payment_events",
  "ventures",
  "profit_box_entries",
  "record_history",
  "reorder_items",
  "shop_role_permissions",
] as const;

/** Staff permissions have a composite owner/role key, not an id column. */
export function backupSortColumn(table: (typeof BACKUP_TABLES)[number]) {
  return table === "shop_role_permissions" ? "role" : "id";
}

/** Every record the owner has, as one JSON object keyed by table. */
export async function exportAllData() {
  const out: Record<string, unknown[]> = {};
  for (const tbl of BACKUP_TABLES) {
    // Paged in a fixed order so large tables are complete, not cut at the response limit.
    out[tbl] = await fetchAll<unknown>((a, b) => supabase.from((tbl === "sale_items" ? "sale_items_read" : tbl === "products" ? "products_read" : tbl) as "sales").select("*").order(backupSortColumn(tbl)).range(a, b));
  }
  const profile = await supabase.from("shop_profile").select("*");
  if (profile.error) throw profile.error;
  return { exported_at: new Date().toISOString(), ...out, shop_profile: profile.data };
}

export const productBatchesQuery = (productId: string) =>
  queryOptions({
    queryKey: ["product_batches", productId],
    queryFn: async () => {
      const [ins, items] = await Promise.all([
        supabase
          .from("stock_movements")
          .select("*")
          .eq("product_id", productId)
          .eq("kind", "in")
          .order("moved_on")
          .order("created_at"),
        supabase
          .from("sale_items")
          .select("quantity, quantity_precise, line_total_birr, unit_price, created_at, sales(sale_date)")
          .eq("product_id", productId)
          .order("created_at")
          .range(0, 9999),
      ]);
      if (ins.error) throw ins.error;
      if (items.error) throw items.error;
      return { batches: ins.data, sales: items.data };
    },
  });

export type CategorySaleRow = { quantity_precise?: number | null; line_total_birr?: number | null; product_id: string | null; quantity: number; unit_price: number; unit_cost: number; sales: { payment_method: string } | null };
export const productSalesQuery = () =>
  queryOptions({
    queryKey: ["sales", "by_product"],
    queryFn: () =>
      fetchAll<CategorySaleRow>((from, to) =>
        supabase
          .from("sale_items_read")
          .select("product_id, quantity, quantity_precise, line_total_birr, unit_price, unit_cost, sales(payment_method)")
          .not("product_id", "is", null)
          .order("created_at")
          .range(from, to),
      ),
  });

export type Supplier = Tables["suppliers"]["Row"];
export type SupplierEntry = Tables["supplier_entries"]["Row"];

export const suppliersQuery = () =>
  queryOptions({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("suppliers").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

export const supplierEntriesQuery = () =>
  queryOptions({
    queryKey: ["supplier_entries"],
    queryFn: () =>
      fetchAll<SupplierEntry>((from, to) =>
        supabase.from("supplier_entries").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).range(from, to),
      ),
  });

/** A delivery linked to a product also adds that quantity to stock (cost per unit = amount ÷ quantity). */
export async function addSupplierEntry(input: {
  supplier_id: string;
  kind: "delivery" | "payment";
  amount: number;
  method: string | null;
  product_id: string | null;
  quantity: number | null;
  entry_date: string;
  note: string | null;
  account_id?: string | null;
}) {
  // The database adds the delivery's stock (and purchase cost) in the same step, and takes it back if the delivery is deleted.
  const { error } = await supabase.from("supplier_entries").insert(input);
  if (error) throw error;
}

export type ShopMember = Tables["shop_members"]["Row"];
export const staffQuery = () =>
  queryOptions({
    queryKey: ["shop_members"],
    queryFn: async () => {
      const { data, error } = await supabase.from("shop_members").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });

export type ShopProfile = Tables["shop_profile"]["Row"];
/** Store details for receipts plus a short-lived URL for the logo (bucket is private). */
export const shopProfileQuery = () =>
  queryOptions({
    queryKey: ["shop_profile"],
    queryFn: async () => {
      const { data, error } = await supabase.from("shop_profile").select("*").maybeSingle();
      if (error) throw error;
      let logoUrl: string | null = null;
      if (data?.logo_path) {
        const { data: signed } = await supabase.storage.from("shop-logos").createSignedUrl(data.logo_path, 60 * 60);
        logoUrl = signed?.signedUrl ?? null;
      }
      return { profile: data, logoUrl };
    },
    staleTime: 1000 * 60 * 30,
  });

export async function saveShopProfile(fields: Partial<Omit<ShopProfile, "owner_id" | "updated_at">>) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Not signed in");
  const { error } = await supabase
    .from("shop_profile")
    .upsert({ owner_id: u.user.id, ...fields, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function uploadShopLogo(file: File) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Not signed in");
  const ext = (file.name.split(".").pop() || "png").toLowerCase();
  const path = `${u.user.id}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("shop-logos").upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  await saveShopProfile({ logo_path: path });
}

export type EqubGroup = Tables["equb_groups"]["Row"];
export type EqubEntry = Tables["equb_entries"]["Row"];
export const equbGroupsQuery = () =>
  queryOptions({
    queryKey: ["equb_groups"],
    queryFn: async () => {
      const { data, error } = await supabase.from("equb_groups").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });
export const equbEntriesQuery = () =>
  queryOptions({
    queryKey: ["equb_entries"],
    queryFn: () =>
      fetchAll<EqubEntry>((from, to) =>
        supabase.from("equb_entries").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).range(from, to),
      ),
  });

export type PersonalLoan = Tables["personal_loans"]["Row"];
export type LoanRepayment = Tables["loan_repayments"]["Row"];
export const loansQuery = () => queryOptions({
  queryKey: ["personal_loans"],
  queryFn: () => fetchAll<PersonalLoan>((from, to) => supabase.from("personal_loans").select("*").order("lent_on", { ascending: false }).order("id").range(from, to)),
});
export const loanRepaymentsQuery = () => queryOptions({
  queryKey: ["loan_repayments"],
  queryFn: () => fetchAll<LoanRepayment>((from, to) => supabase.from("loan_repayments").select("*").order("paid_on", { ascending: false }).order("id").range(from, to)),
});

export type StockOverview = Pick<Product, "id" | "category" | "stock" | "unit_cost" | "low_stock_alert">;
export const stockOverviewQuery = () => queryOptions({
  queryKey: ["products", "overview"], staleTime: 60_000,
  queryFn: () => fetchAll<StockOverview>((a, b) => supabase.from("products_read" as "products").select("id,category,stock,unit_cost,low_stock_alert").order("id").range(a, b)),
});
type StockSource = "products_read" | "low_stock_products" | "sale_products";
function filteredStock(search: string, category: string | null, low = false, source: StockSource = low ? "low_stock_products" : "products_read") {
  let query = supabase.from(source as "products").select("*", { count: "exact" });
  const term = search.trim().replace(/[%_\\]/g, "\\$&");
  if (term) query = query.or(`name.ilike.${JSON.stringify(`%${term}%`)},barcode.eq.${JSON.stringify(search.trim())}`);
  if (category !== null) query = category === "" ? query.or('category.is.null,category.eq.""') : query.eq("category", category);
  // On the New sale page, what sold most often in the last 90 days comes first.
  if (source === "sale_products") query = query.order("sold_count" as "name", { ascending: false });
  return query.order("name").order("id");
}
export const salePickQuery = (page: number, search: string, category: string | null) => queryOptions({
  queryKey: ["products", "pick", page, search, category], staleTime: 60_000,
  // The kept product list answers while the service is away, so selling never stops at an empty list.
  networkMode: "always", retry: false,
  queryFn: async ({ client }) => {
    const kept = () => client.getQueryData<Product[]>(saleCatalogQuery().queryKey);
    const range = stockPageRange(page);
    const local = kept();
    if (local && getTrouble()) return pickFromCatalog(local, page, search, category);
    const { data, error, count, status } = await filteredStock(search, category, false, "sale_products").range(range.from, range.to);
    if (error) {
      const list = kept();
      if (list && failureKind({ ...error, status }, navigator.onLine)) return pickFromCatalog(list, page, search, category);
      throw withStatus(error, status);
    }
    return { rows: data ?? [], total: count ?? 0 };
  },
});
/** Every product, best sellers first, kept on the phone for selling while the service is away. */
export const saleCatalogQuery = () => queryOptions({
  queryKey: ["products", "catalog"], staleTime: 6 * 3600_000, gcTime: Infinity,
  queryFn: () => fetchAll<Product>((a, b) => filteredStock("", null, false, "sale_products").range(a, b)),
});
/** The same page, search and category as the backend query, on the kept list. */
export function pickFromCatalog(list: Product[], page: number, search: string, category: string | null) {
  const term = search.trim().toLowerCase();
  const hits = list.filter((p) => (!term || p.name.toLowerCase().includes(term) || p.barcode === search.trim()) && (category === null || (p.category ?? "") === category));
  const range = stockPageRange(page);
  return { rows: hits.slice(range.from, range.to + 1), total: hits.length };
}
export const stockPageQuery = (page: number, search: string, category: string | null, low = false) => queryOptions({
  queryKey: ["products", "page", page, search, category, low], staleTime: 60_000,
  queryFn: async () => {
    const range = stockPageRange(page);
    const { data, error, count } = await filteredStock(search, category, low).range(range.from, range.to);
    if (error) throw error;
    return { rows: data ?? [], total: count ?? 0 };
  },
});
export async function stockForPrint(search: string, category: string | null, low = false) {
  return fetchAll<Product>((a, b) => filteredStock(search, category, low).range(a, b));
}
export async function findBarcode(code: string) {
  const { data, error } = await supabase.from("products_read" as "products").select("*").eq("barcode", code).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export type Venture = Tables["ventures"]["Row"];
export type ProfitBoxEntry = Tables["profit_box_entries"]["Row"];
export const venturesQuery = () => queryOptions({
  queryKey: ["ventures"],
  queryFn: () => fetchAll<Venture>((a, b) => supabase.from("ventures").select("*").order("name").order("id").range(a, b)),
});
export const profitBoxQuery = () => queryOptions({
  queryKey: ["profit_box_entries"],
  queryFn: () => fetchAll<ProfitBoxEntry>((a, b) => supabase.from("profit_box_entries").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(a, b)),
});

export type PaymentAllocation = Tables["payment_allocations"]["Row"];
/** Which debt items each payment was applied to (crossed-off items). */
export const allocationsQuery = () => queryOptions({
  queryKey: ["payment_allocations"],
  queryFn: () => fetchAll<PaymentAllocation>((a, b) => supabase.from("payment_allocations").select("*").order("id").range(a, b)),
});
export type PaymentPromise = Tables["payment_promises"]["Row"];
export const promisesQuery = () => queryOptions({
  queryKey: ["payment_promises"],
  queryFn: () => fetchAll<PaymentPromise>((a, b) => supabase.from("payment_promises").select("*").order("promised_on").order("id").range(a, b)),
});
export type RecordHistoryRow = Tables["record_history"]["Row"];
export const recordHistoryQuery = (customerId: string) => queryOptions({
  queryKey: ["record_history", customerId],
  queryFn: async () => {
    const { data, error } = await supabase.from("record_history").select("*").eq("customer_id", customerId).neq("action", "created").order("changed_at", { ascending: false }).order("id").limit(200);
    if (error) throw error;
    return data;
  },
});
export const AUDIT_PAGE_SIZE = 50;
export type AuditAction = "created" | "edited" | "deleted" | "reopened";
/** One page of the shop-wide audit log, newest first; the count covers every matching entry. */
export const auditLogQuery = (page: number, action?: AuditAction) => queryOptions({
  queryKey: ["record_history", "audit", page, action ?? "all"],
  queryFn: async () => {
    let q = supabase.from("record_history").select("*", { count: "exact" });
    if (action) q = q.eq("action", action);
    const from = (page - 1) * AUDIT_PAGE_SIZE;
    const { data, error, count } = await q.order("changed_at", { ascending: false }).order("id").range(from, from + AUDIT_PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data, total: count ?? 0 };
  },
});
export async function addPromise(input: { customer_id: string; amount: number; promised_on: string; made_on: string; note: string | null }) {
  const { error } = await supabase.from("payment_promises").insert(input);
  if (error) throw error;
}
export async function setReliabilityOverride(id: string, tag: string | null) {
  const { error } = await supabase.from("customers").update({ reliability_override: tag }).eq("id", id);
  if (error) throw error;
}

export type ProductTotalsRow = ProductTotals & { product_id: string | null; name: string | null; unit: string | null };
/** Every product's sales, saved cost and loss for a period; the row without a product holds sale lines not linked to stock. */
export const productTotalsQuery = (from: string, to: string) => queryOptions({
  queryKey: ["sales", "product_totals", from, to],
  queryFn: () => fetchAll<ProductTotalsRow>((a, b) => supabase.rpc("product_profit_totals", { p_from: from, p_to: to }).order("product_id").range(a, b)),
});
export const productDailyQuery = (productId: string, from: string, to: string) => queryOptions({
  queryKey: ["sales", "product_daily", productId, from, to],
  queryFn: () => fetchAll<ProductDay & { quantity: number; cost: number }>((a, b) => supabase.rpc("product_daily_sales", { p_product: productId, p_from: from, p_to: to }).order("sale_date").range(a, b)),
});

export const unlinkedProductSalesQuery = (from: string, to: string, page: number) => queryOptions({
  queryKey: ["sales", "unlinked_products", from, to, page],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("unlinked_product_sales", { p_from: from, p_to: to, p_offset: page * 25 });
    if (error) throw error;
    return data;
  },
});
export const rankingSuggestionsQuery = (name: string) => queryOptions({
  queryKey: ["ranking_suggestions", name],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("ranking_product_suggestions", { p_name: name });
    if (error) throw error;
    return data;
  },
});
export async function linkRankingProduct(saleItemId: string, productId: string) {
  const { error } = await supabase.from("product_ranking_links").insert({ sale_item_id: saleItemId, product_id: productId });
  if (error) throw error;
}

/** The letter shown where a shop has no logo yet. */
export function shopInitial(p?: Pick<ShopProfile, "message_shop_name" | "store_name"> | null) {
  return [...(p?.message_shop_name || p?.store_name || "ሱቅ").trim()][0]?.toUpperCase() ?? "ሱ";
}

/** How far the guided setup is; counts only, so it stays quick in a large shop. */
export const setupProgressQuery = () => queryOptions({
  queryKey: ["setup_progress"],
  queryFn: async () => {
    const head = { count: "exact", head: true } as const;
    const [profile, accounts, products, samples, staff] = await Promise.all([
      supabase.from("shop_profile").select("business_type_chosen, store_name").maybeSingle(),
      supabase.from("money_accounts").select("id", head),
      supabase.from("products").select("id", head),
      supabase.from("demo_records").select("record_id", head).eq("table_name", "products"),
      supabase.from("shop_members").select("id", head),
    ]);
    const error = [profile, accounts, products, samples, staff].find((r) => r.error)?.error;
    if (error) throw error;
    return setupProgress({ profile: profile.data, accounts: accounts.count ?? 0, products: products.count ?? 0, sampleProducts: samples.count ?? 0, staff: staff.count ?? 0 });
  },
});

export type DemoStatus = { loaded: boolean; can_load: boolean; own_records: number };
export const demoStatusQuery = () => queryOptions({
  queryKey: ["demo_status"],
  staleTime: 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("demo_data_status");
    if (error) throw error;
    return data as DemoStatus;
  },
});
export async function loadDemoData(lang: string) {
  const { error } = await supabase.rpc("load_demo_data", { p_lang: lang });
  if (error) throw error;
}
export async function removeDemoData() {
  const { error } = await supabase.rpc("remove_demo_data");
  if (error) throw error;
}

/** Saves checked products with their starting stock in one step: all of them or none. Names already in stock are skipped. */
export async function importProducts(rows: ImportRow[]) {
  const { data, error } = await supabase.rpc("import_products", {
    p_rows: rows.map((r) => ({ name: r.name.trim(), unit: r.unit, unit_price: Number(r.price), unit_cost: Number(r.cost), quantity: Number(r.quantity), barcode: r.barcode.trim() })),
  });
  if (error) throw error;
  return data as { added: number; skipped: string[] };
}

export type DayClosing = Tables["day_closings"]["Row"];
export const dayClosingsQuery = () => queryOptions({
  queryKey: ["day_closings"],
  queryFn: () => fetchAll<DayClosing>((a, b) => supabase.from("day_closings").select("*").order("closing_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(a, b)),
});

/** Whether a day has a closing that still counts. */
export const dayClosedQuery = (day: string) => queryOptions({
  queryKey: ["day_closings", "closed", day],
  queryFn: async () => {
    const { data, error } = await supabase.from("day_closings").select("id").eq("closing_date", day).is("reopened_at", null).limit(1);
    if (error) throw error;
    return data.length > 0;
  },
});

/** The day's totals, worked out in the database so an employee gets sums without the records behind them. */
export const dayStateQuery = (day: string) => queryOptions({
  queryKey: ["day_cash", day],
  staleTime: 0,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("day_closing_state", { p_day: day });
    if (error) throw error;
    return data as unknown as DayState;
  },
});

export async function closeDay(v: { day: string; opening: number; counted: number; taken: number; note: string; state: DayState }) {
  const { error } = await supabase.rpc("close_day", { p_day: v.day, p_opening: v.opening, p_counted: v.counted, p_taken: v.taken, p_note: v.note, p_cash_in: v.state.cash_in, p_cash_out: v.state.cash_out });
  if (error) throw error;
}
export async function reopenDayClosing(id: string) {
  const { data, error } = await supabase.from("day_closings").update({ reopened_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("not allowed");
}

export type PaymentSms = Tables["payment_sms"]["Row"];
export const paymentSmsQuery = () => queryOptions({
  queryKey: ["payment_sms"],
  queryFn: () => fetchAll<PaymentSms>((a, b) => supabase.from("payment_sms").select("*").order("created_at", { ascending: false }).order("id").range(a, b)),
});
export async function confirmPaymentSms(row: Pick<PaymentSms, "method" | "amount" | "reference" | "sender" | "received_on"> & { sale_id?: string; debt_payment_id?: string }) {
  const { error } = await supabase.from("payment_sms").insert(row);
  if (error) throw error;
}
/** Matches a message that was waiting in the Unmatched list. */
export async function matchPaymentSms(id: string, link: { sale_id?: string; debt_payment_id?: string }) {
  const { data, error } = await supabase.from("payment_sms").update(link).eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("not allowed");
}
export async function undoPaymentSms(id: string) {
  const { error } = await supabase.from("payment_sms").delete().eq("id", id);
  if (error) throw error;
}
