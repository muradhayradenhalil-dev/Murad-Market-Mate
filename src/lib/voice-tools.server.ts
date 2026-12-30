import { shopDateISO } from "./format";
import { fetchAll } from "./pagination";
import { saveSale } from "./sale-save";
import process from "node:process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canUseAdvisor, loadAdvisorSnapshot } from "./advisor.server";
import { SHOP_AREAS, voiceToolAllowed, type AreaAccess } from "./voice-access";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, creditLimitCheck, customerBalances, uncheckedPaid, itemsRevenue, lineTotal, roundQuantity, roundTo, saleFromAmount, unitPriceFromLineTotal } from "./finance";

type Db = SupabaseClient<Database>;

/** A Supabase client acting as the signed-in caller, so shop RLS and role areas apply to every voice action. */
export async function voiceShopClient(token: string): Promise<Db> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key || !token) throw new Error("Sign in to use the voice assistant");
  const db = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new Error("Sign in to use the voice assistant");
  return db;
}

/** What the caller's role reaches, asked of the database so voice offers exactly what the rules allow. */
export async function loadVoiceAccess(db: Db): Promise<AreaAccess> {
  const results = await Promise.all(SHOP_AREAS.map((area) => db.rpc("shop_can", { area })));
  if (results.some((r) => r.error)) throw new Error("Could not check shop permissions");
  return Object.fromEntries(SHOP_AREAS.map((area, i) => [area, results[i]?.data === true])) as AreaAccess;
}

/** Shop day in Ethiopia (UTC+3). */
const shopToday = () => shopDateISO();

type SaleItemArg = { product_id: string; quantity: number | null; unit_price: number | null; line_total: number | null; amount_birr: number | null; units_per_bulk: number };
type Proposal =
  | { kind: "sale"; sale_date?: string; sale_id?: string; account_id?: string | null; payment_method: string; customer_id: string | null; items: { product_id: string; item_name: string; quantity: number; unit_price: number; unit_cost: number; unit: string; line_total: number; line_total_birr?: number; amount_birr?: number; units_per_bulk?: number }[]; total: number }
  | { kind: "delete_sale"; sale_id: string; total: number; customer: string | null; date: string }
  | { kind: "expense"; amount: number; category: string; description: string | null; method: string }
  | { kind: "new_product"; product_name: string; unit: string; unit_cost: number; unit_price: number; quantity: number }
  | { kind: "stock_in"; product_id: string; product_name: string; quantity: number; unit_cost: number | null };

export type VoiceOperation = {
  id: string;
  status: "awaiting_confirmation" | "executing" | "succeeded" | "failed" | "cancelled";
  proposal: Proposal;
  record_id?: string;
  error?: string;
};

export type ShopUpdate = { operation: VoiceOperation };

const obj = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Invalid arguments");
  return v as Record<string, unknown>;
};
const pos = (v: unknown, name: string) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1e9) throw new Error(`Invalid ${name}`);
  return v;
};
const str = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

const moneyItems = <T extends { quantity: number | null; unit_price: number | null; unit_cost: number | null }>(items: T[]) => items.map((i) => ({ ...i, quantity: i.quantity ?? 0, unit_price: i.unit_price ?? 0, unit_cost: i.unit_cost ?? 0 }));

const nullableNumber = { anyOf: [{ type: "number" }, { type: "null" }] };
const nullableString = { anyOf: [{ type: "string" }, { type: "null" }] };

type ShopToolDefinition = { type: "function"; name: string; description: string; parameters: { type: string; properties: Record<string, unknown>; required: string[]; additionalProperties: boolean }; strict: boolean };
export const shopToolDefinitions: ShopToolDefinition[] = [
  {
    type: "function" as const,
    name: "find_products",
    description: "Search stock products by name (Amharic or English) or barcode. Returns id, name, unit, price, cost and stock.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "find_customers",
    description: "Search customers by name or phone. Needed before a credit sale.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "customer_details",
    description: "A customer's credit limit, balance owed, credit left and recent credit sales and payments. Use an id from find_customers.",
    parameters: { type: "object", properties: { customer_id: { type: "string" } }, required: ["customer_id"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "today_overview",
    description: "Today's sales revenue, number of sales, expenses total and low-stock products.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "business_review",
    description: "Read-only figures for advice and decisions: last 30 days profit and loss against the 30 days before, forecast, best sellers, what to restock, price suggestions and customer credit by age. Use when the owner asks how the shop is doing, for advice, or what to do next.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_sale",
    description: "Prepare (not save) a sale. Use product ids from find_products. Per item: unit_price when the owner names a price per unit; line_total when the owner names the amount for the whole item line (e.g. \"two for 190\"); both null uses the product price. When only a Birr amount is spoken, set quantity null and amount_birr to that amount, using unit_price as the single or bulk selling price and units_per_bulk for a dozen/package (otherwise null). The backend does all multiplication and the total; never compute them yourself. Returns an operation_id to confirm.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: { product_id: { type: "string" }, quantity: nullableNumber, unit_price: nullableNumber, line_total: nullableNumber, amount_birr: nullableNumber, units_per_bulk: nullableNumber },
            required: ["product_id", "quantity", "unit_price", "line_total", "amount_birr", "units_per_bulk"],
            additionalProperties: false,
          },
        },
        payment_method: { type: "string", enum: PAYMENT_METHODS },
        customer_id: nullableString,
      },
      required: ["items", "payment_method", "customer_id"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_expense",
    description: "Prepare (not save) an expense for today. Returns an operation_id to confirm.",
    parameters: {
      type: "object",
      properties: {
        amount: { type: "number" },
        category: { type: "string", enum: [...EXPENSE_CATEGORIES] },
        description: nullableString,
        method: { type: "string", enum: ["cash", "telebirr", "bank"] },
      },
      required: ["amount", "category", "description", "method"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_stock_in",
    description: "Prepare (not save) incoming stock for a product. unit_cost when the owner names a cost per unit; total_cost when they name what the whole batch cost; never compute either yourself. Returns an operation_id to confirm.",
    parameters: {
      type: "object",
      properties: { product_id: { type: "string" }, quantity: { type: "number" }, unit_cost: nullableNumber, total_cost: nullableNumber },
      required: ["product_id", "quantity", "unit_cost", "total_cost"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function" as const,
    name: "propose_new_product",
    description: "Prepare a brand-new stock product with its name, base unit, purchase price per base unit, selling price per base unit, and initial base quantity. Does not save until the owner confirms. Do not invent prices or units; ask when missing. Existing names are rejected at save; use propose_stock_in for existing products.",
    parameters: { type: "object", properties: { product_name: { type: "string" }, unit: { type: "string", enum: ["kg", "g", "piece", "liter"] }, unit_cost: { type: "number" }, unit_price: { type: "number" }, quantity: { type: "number" } }, required: ["product_name", "unit", "unit_cost", "unit_price", "quantity"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "quote_price",
    description: "Answer 'how much is N of X?' without recording anything. The backend multiplies quantity by the product price; read back its total_birr exactly.",
    parameters: { type: "object", properties: { product_id: { type: "string" }, quantity: { type: "number" } }, required: ["product_id", "quantity"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "confirm_operation",
    description: "Save a prepared operation. Call ONLY after the owner clearly said yes to that exact summary after hearing it.",
    parameters: { type: "object", properties: { operation_id: { type: "string" } }, required: ["operation_id"], additionalProperties: false },
    strict: true,
  },
  {
    type: "function" as const,
    name: "cancel_operation",
    description: "Discard a prepared operation that was not saved yet.",
    parameters: { type: "object", properties: { operation_id: { type: "string" } }, required: ["operation_id"], additionalProperties: false },
    strict: true,
  },
];

const saleDefinition = shopToolDefinitions.find((t) => t.name === "propose_sale")!;
shopToolDefinitions.push({ type: "function", name: "find_sales", description: "Find saved sales by date and optional customer id; read the ids, items and exact totals before editing or deleting. Never guess which sale.", parameters: { type: "object", properties: { date: { type: "string" }, customer_id: nullableString }, required: ["date","customer_id"], additionalProperties: false }, strict: true });
shopToolDefinitions.push({ type: "function", name: "propose_edit_sale", description: "Prepare a correction of an identified saved sale, replacing it in place, not creating a second sale. Use ids from find_sales or the just-saved operation, and read the corrected items and exact total before confirmation.", parameters: { ...saleDefinition.parameters, properties: { ...saleDefinition.parameters.properties, sale_id: {type:"string"}, account_id: nullableString }, required: ["items","payment_method","customer_id","sale_id","account_id"] }, strict: true });
shopToolDefinitions.push({ type: "function", name: "propose_delete_sale", description: "Prepare deletion of one identified sale; its stock returns and credit is removed only after the owner confirms this exact sale.", parameters: { type: "object", properties: { sale_id: {type:"string"} }, required:["sale_id"], additionalProperties:false }, strict:true });
shopToolDefinitions.push({ type: "function", name: "bank_activity", description: "Read bank and Telebirr account activity for a date and optional account id, including incoming and outgoing amounts and account names. Read only.", parameters: { type:"object", properties:{ date:{type:"string"},account_id:nullableString }, required:["date","account_id"],additionalProperties:false },strict:true });

/** Per-call tool runner. Writes go through propose → confirm, and each operation executes at most once. */
export function createShopTools(db: Db, onUpdate: (update: ShopUpdate) => void, access: AreaAccess) {
  const operations = new Map<string, VoiceOperation>();
  let lastSaleId: string | null = null;
  let correctionRequested = false;
  function setUserSpeech(text: string) { if (/correct|change|replace|አስተካክል|ቀይር|ሳይሆን/i.test(text)) correctionRequested = true; }

  function propose(proposal: Proposal) {
    // A new proposal replaces any unconfirmed one: the request changed.
    for (const op of operations.values()) {
      if (op.status === "awaiting_confirmation") {
        op.status = "cancelled";
        onUpdate({ operation: { ...op } });
      }
    }
    const op: VoiceOperation = { id: crypto.randomUUID(), status: "awaiting_confirmation", proposal };
    operations.set(op.id, op);
    onUpdate({ operation: { ...op } });
    return { operation_id: op.id, status: op.status, summary: proposal, next_step: "Say ONE short Amharic sentence (English if the owner spoke English) with the items, their quantities and the total exactly as given here, then ask for a yes. Do not recalculate, round or add tax. Wait for the owner's yes." };
  }

  async function execute(op: VoiceOperation) {
    const p = op.proposal;
    if (p.kind === "sale") {
      let data;
      try {
        data = await saveSale(db, {
          sale_id: p.sale_id ?? null,
          request_id: op.id,
          account_id: p.account_id ?? null,
          sale_date: p.sale_date ?? shopToday(),
          payment_method: p.payment_method,
          customer_id: p.customer_id ?? null,
          note: "Voice assistant",
          items: p.items.map((i) => i.amount_birr == null ? i : { ...i, unit_price: i.unit_price * (i.units_per_bulk ?? 1) }),
        });
      } catch (e) { throw new Error((e as { message?: string }).message ?? "Sale not saved"); }
      lastSaleId = String(data); correctionRequested = false;
      return data;
    }
    if (p.kind === "delete_sale") {
      const { error } = await db.from("sales").delete().eq("id", p.sale_id);
      if (error) throw new Error(error.message);
      return p.sale_id;
    }
    if (p.kind === "expense") {
      const { data, error } = await db
        .from("expenses")
        .insert({ expense_date: shopToday(), amount: p.amount, category: p.category, description: p.description, method: p.method })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return data.id;
    }
    if (p.kind === "new_product") {
      const { data, error } = await db.rpc("create_stock_product", { p_name: p.product_name, p_unit: p.unit, p_unit_cost: p.unit_cost, p_unit_price: p.unit_price, p_quantity: p.quantity });
      if (error) throw new Error(error.message);
      return data;
    }
    const { data, error } = await db
      .from("stock_movements")
      .insert({ product_id: p.product_id, kind: "in", quantity: p.quantity, unit_cost: p.unit_cost, note: "Voice assistant" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    // Same as the Stock screen: a restock with a cost becomes the product's purchase cost for the next sale.
    if (p.unit_cost != null && Number(p.unit_cost) > 0) {
      const cost = await db.from("products").update({ unit_cost: Number(p.unit_cost) }).eq("id", p.product_id);
      if (cost.error) throw new Error(cost.error.message);
    }
    return data.id;
  }

  async function run(name: string, rawArgs: unknown): Promise<unknown> {
    if (!voiceToolAllowed(name, access)) return { error: "This account is not allowed to do that. Say so in one short sentence." };
    const args = obj(rawArgs);
    if (name === "find_products") {
      const q = (str(args["query"], 80) ?? "").replace(/[%,()]/g, " ").trim();
      const cols = "id, name, unit, unit_price, unit_cost, stock, category";
      const { data, error } = await db.from("products_read" as "products").select(cols).or(`name.ilike.%${q}%,barcode.eq.${q}`).limit(8);
      if (error) throw new Error(error.message);
      if (data?.length) return { products: data };
      const aliased = await db.from("products_read" as "products").select(`${cols}, aliases`).not("aliases", "eq", "{}").limit(1000);
      const hits = matchAliases(aliased.data ?? [], q);
      if (hits.length) return { products: hits.slice(0, 8) };
      // Spoken names may be Amharic, English or a transliteration of what is stored:
      // return the catalog so the model can match by meaning or sound.
      // The catalog only needs enough to pick a name; prices and stock come from the
      // tools that use them, so this fallback stays small and the reply stays quick.
      const all = await db.from("products").select("id, name, unit, unit_price").order("name").limit(300);
      if (all.error) throw new Error(all.error.message);
      return { products: [], no_exact_match: true, catalog: all.data, hint: "Pick the product whose name means or sounds like the spoken word (Amharic, English or transliteration). Ask if unsure." };
    }
    if (name === "find_customers") {
      const q = (str(args["query"], 80) ?? "").replace(/[%,()]/g, " ").trim();
      // Numbers are saved as +251…, but people say them with a leading 0.
      const phoneTerm = /^[\d\s+-]+$/.test(q) ? q.replace(/\D/g, "").replace(/^(251|0)/, "") || q : q;
      const { data, error } = await db.from("customers").select("id, name, phone, credit_limit").eq("archived", false).or(`name.ilike.%${q}%,phone.ilike.%${phoneTerm}%`).limit(8);
      if (error) throw new Error(error.message);
      if (data?.length) return { customers: data };
      const all = await db.from("customers").select("id, name, phone, credit_limit").eq("archived", false).order("name").limit(300);
      if (all.error) throw new Error(all.error.message);
      return { customers: [], no_exact_match: true, catalog: all.data, hint: "Pick the customer whose name matches the spoken name in Amharic (ፊደል) or Latin spelling. Ask if two are similar." };
    }
    if (name === "customer_details") {
      const id = str(args["customer_id"], 64);
      if (!id) throw new Error("Invalid customer");
      type CSale = { sale_date: string; payment_method: string; customer_id: string | null; sale_items: { quantity: number; quantity_precise: number | null; line_total_birr: number | null; unit_price: number; unit_cost: number; item_name: string }[] };
      type CPay = { needs_check: boolean; customer_id: string; amount: number; paid_on: string; method: string };
      const c = await db.from("customers").select("id, name, phone, credit_limit, balance_adjustment").eq("id", id).maybeSingle();
      if (c.error) throw new Error("Could not load the customer");
      // Every credit sale and payment counts toward the balance; only the spoken preview is cut to five.
      const sales = { data: await fetchAll<CSale>((from, to) => db.from("sales").select("sale_date, payment_method, customer_id, sale_items:sale_items_read(quantity, quantity_precise, line_total_birr, unit_price, unit_cost, item_name)").eq("customer_id", id).eq("payment_method", "credit").order("sale_date", { ascending: false }).order("id").range(from, to)) };
      const pays = { data: await fetchAll<CPay>((from, to) => db.from("debt_payments").select("customer_id, amount, paid_on, method, needs_check").eq("customer_id", id).order("paid_on", { ascending: false }).order("id").range(from, to)) };
      if (!c.data) return { error: "Unknown customer; use find_customers" };
      const b = customerBalances([id], (sales.data ?? []).map((s) => ({...s,sale_items:moneyItems(s.sale_items)})), pays.data ?? [], [c.data])[id]!;
      const limit = creditLimitCheck(b.balance + uncheckedPaid(id, pays.data), c.data.credit_limit);
      return {
        name: c.data.name,
        phone: c.data.phone,
        balance_birr: b.balance,
        credit_limit_birr: limit.hasLimit ? Number(c.data.credit_limit) : null,
        credit_left_birr: limit.hasLimit ? limit.remaining : null,
        over_limit: limit.over,
        payments_waiting_for_owner_check_birr: uncheckedPaid(id, pays.data),
        recent_credit_sales: (sales.data ?? []).slice(0, 5).map((s) => ({ date: s.sale_date, total_birr: itemsRevenue(moneyItems(s.sale_items ?? [])), items: (s.sale_items ?? []).map((i) => `${i.quantity} ${i.item_name}`) })),
        recent_payments: (pays.data ?? []).slice(0, 5),
      };
    }
    if (name === "today_overview") {
      const today = shopToday();
      type TSale = { id: string; sale_items: { quantity: number; quantity_precise: number | null; line_total_birr: number | null; unit_price: number; unit_cost: number }[] };
      type TLow = { name: string; stock: number; low_stock_alert: number; unit: string };
      // Paged so a busy day or a large catalogue is never cut off at 1,000 rows.
      const sales = { data: await fetchAll<TSale>((from, to) => db.from("sales").select("id, sale_items:sale_items_read(quantity, quantity_precise, line_total_birr, unit_price, unit_cost)").eq("sale_date", today).order("id").range(from, to)) };
      const expenses = { data: access.money ? await fetchAll<{ amount: number }>((from, to) => db.from("expenses").select("amount").eq("expense_date", today).order("id").range(from, to)) : [] };
      const low = { data: await fetchAll<TLow>((from, to) => db.from("products").select("name, stock, low_stock_alert, unit").order("id").range(from, to)) };
      const items = (sales.data ?? []).flatMap((s) => s.sale_items ?? []);
      return {
        date: today,
        sales_count: sales.data?.length ?? 0,
        revenue_birr: itemsRevenue(moneyItems(items)),
        ...(access.money ? { expenses_birr: Math.round((expenses.data ?? []).reduce((t, e) => t + Number(e.amount), 0) * 100) / 100 } : {}),
        low_stock: (low.data ?? []).filter((p) => Number(p.stock) <= Number(p.low_stock_alert)).slice(0, 10),
      };
    }
    if (name === "business_review") {
      if (!(await canUseAdvisor(db))) return { error: "Only the owner and managers can hear business advice." };
      return {
        figures: await loadAdvisorSnapshot(db),
        hint: "Advice only; nothing is recorded. Say the two or three most useful points in short sentences, quoting these figures exactly. Never invent or recalculate numbers.",
      };
    }
    if (name === "find_sales") {
      const date = str(args["date"], 10); if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Specify a date");
      let query = db.from("sales").select("id,sale_date,payment_method,customer_id,account_id,sale_items:sale_items_read(id,item_name,product_id,quantity,quantity_precise,unit_price,unit_cost,line_total_birr,unit),customers(name)").eq("sale_date", date).order("created_at", {ascending:false}).limit(20);
      const customer = str(args["customer_id"],64); if (customer) query = query.eq("customer_id", customer);
      const {data,error} = await query; if(error) throw new Error(error.message); return {sales:data};
    }
    if (name === "bank_activity") {
      const date = str(args["date"],10); if(!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Specify a date");
      const accounts=await db.from("money_accounts").select("id,name,nickname,kind,opening_balance").in("kind",["bank","telebirr"]).order("id");if(accounts.error)throw new Error(accounts.error.message);
      let query=db.from("account_transactions").select("id,account_id,direction,amount,txn_date,description").eq("txn_date",date).order("created_at",{ascending:false}).limit(50);
      const account=str(args["account_id"],64);if(account)query=query.eq("account_id",account);
      const {data,error}=await query;if(error)throw new Error(error.message);return {accounts:accounts.data,transactions:data,preview_limit:50};
    }
    if (name === "propose_delete_sale") {
      const id=str(args["sale_id"],64);if(!id)throw new Error("Identify the sale first");
      const allowed=await db.rpc("shop_can_delete");if(!allowed.data)throw new Error("You do not have permission to delete sales");
      const {data,error}=await db.from("sales").select("id,sale_date,sale_items:sale_items_read(quantity,quantity_precise,unit_price,unit_cost,line_total_birr),customers(name)").eq("id",id).single();if(error||!data)throw new Error("Sale not found");
      return propose({kind:"delete_sale",sale_id:id,date:data.sale_date,customer:data.customers?.name??null,total:itemsRevenue(moneyItems(data.sale_items))});
    }
    if (name === "propose_sale" || name === "propose_edit_sale") {
      const target = name === "propose_edit_sale" ? str(args["sale_id"],64) : correctionRequested ? lastSaleId : null;
      if (name === "propose_edit_sale" && !target) throw new Error("Identify the sale to correct first");
      const previous = target ? await db.from("sales").select("id,sale_date,sale_items:sale_items_read(id,product_id)").eq("id",target).single() : null;
      if (previous?.error) throw new Error("Sale to correct not found");
      const method = args["payment_method"];
      if (typeof method !== "string" || !PAYMENT_METHODS.includes(method as never)) throw new Error("Invalid payment method");
      const shop = await db.from("shop_profile").select("payment_methods").maybeSingle();
      if (shop.error) throw new Error(shop.error.message);
      if (!target && shop.data && !shop.data.payment_methods.includes(method)) return { error: "This payment method is switched off in Settings. Say so and ask for another one." };
      if (method === "credit") {
        const allowed = await db.rpc("shop_can", { area: "record_credit" });
        if (!allowed.data) return { error: "This account is not allowed to record credit. Say so in one short sentence." };
      }
      const customer = str(args["customer_id"], 64);
      if (method === "credit" && !customer) return { error: "A credit sale needs a customer. Use find_customers first." };
      const raw = Array.isArray(args["items"]) ? (args["items"] as unknown[]) : [];
      if (!raw.length || raw.length > 30) throw new Error("Invalid items");
      const wanted: SaleItemArg[] = raw.map((r) => {
        const o = obj(r);
        const id = str(o["product_id"], 64);
        if (!id) throw new Error("Invalid product");
        return {
          product_id: id,
          quantity: o["quantity"] == null ? null : roundQuantity(pos(o["quantity"], "quantity")),
          amount_birr: o["amount_birr"] == null ? null : pos(o["amount_birr"], "amount"),
          units_per_bulk: o["units_per_bulk"] == null ? 1 : pos(o["units_per_bulk"], "package quantity"),
          unit_price: o["unit_price"] == null ? null : pos(o["unit_price"], "price"),
          line_total: o["line_total"] == null ? null : pos(o["line_total"], "line total"),
        };
      });
      const { data, error } = await db.from("products_read" as "products").select("id, name, unit, unit_price, unit_cost, stock").in("id", wanted.map((w) => w.product_id));
      if (error) throw new Error(error.message);
      const items = wanted.map((w) => {
        const p = data?.find((x) => x.id === w.product_id);
        if (!p) throw new Error("Unknown product; use find_products");
        if (w.amount_birr != null) {
          const computed = saleFromAmount(w.amount_birr, w.unit_price ?? Number(p.unit_price) * w.units_per_bulk, w.units_per_bulk);
          return { product_id: p.id, item_name: p.name, ...computed, unit_cost: Number(p.unit_cost), unit: p.unit, line_total: computed.line_total_birr, amount_birr: w.amount_birr, units_per_bulk: w.units_per_bulk };
        }
        if (w.quantity == null || w.quantity <= 0) throw new Error("Specify a quantity or received Birr amount");
        const unit_price = w.line_total != null ? unitPriceFromLineTotal(w.line_total, w.quantity) : roundTo(w.unit_price ?? Number(p.unit_price), 2);
        return { product_id: p.id, item_name: p.name, quantity: w.quantity, unit_price, unit_cost: Number(p.unit_cost), unit: p.unit, line_total: lineTotal(w.quantity, unit_price) };
      });
      const short = items.flatMap((w) => {
        const p = data!.find((x) => x.id === w.product_id)!;
        return w.quantity > Number(p.stock) ? [{ product: p.name, in_stock: Number(p.stock), requested: w.quantity }] : [];
      });
      const linked = items.map((i) => { const old = previous?.data?.sale_items.find((x) => x.product_id === i.product_id); return old ? {...i,id:old.id} : i; });
      const res = propose({ kind: "sale", ...(target ? {sale_id:target, sale_date:previous?.data?.sale_date ?? shopToday()} : {}), account_id:str(args["account_id"],64), payment_method: method, customer_id: customer, items:linked, total: itemsRevenue(items) });
      return short.length ? { ...res, stock_warning: short, warning_hint: "Tell the owner these items have less stock than requested before asking to confirm; stock will go below zero if they confirm." } : res;
    }
    if (name === "propose_expense") {
      const category = args["category"];
      const method = args["method"];
      if (typeof category !== "string" || !EXPENSE_CATEGORIES.includes(category as never)) throw new Error("Invalid category");
      if (method !== "cash" && method !== "telebirr" && method !== "bank") throw new Error("Invalid method");
      return propose({ kind: "expense", amount: pos(args["amount"], "amount"), category, description: str(args["description"]), method });
    }
    if (name === "quote_price") {
      const id = str(args["product_id"], 64);
      if (!id) throw new Error("Invalid product");
      const quantity = pos(args["quantity"], "quantity");
      const { data, error } = await db.from("products").select("id, name, unit, unit_price").eq("id", id).maybeSingle();
      if (error || !data) throw new Error("Unknown product; use find_products");
      const unit_price = Number(data.unit_price);
      return { product_name: data.name, unit: data.unit, quantity, unit_price_birr: unit_price, total_birr: lineTotal(quantity, unit_price), recorded: false };
    }
    if (name === "propose_new_product") {
      const product_name = str(args["product_name"]);
      const unit = str(args["unit"]);
      if (!product_name || !unit || !["kg", "g", "piece", "liter"].includes(unit)) throw new Error("Specify the new product name and base unit");
      const cost = args["unit_cost"], price = args["unit_price"];
      if (typeof cost !== "number" || !Number.isFinite(cost) || cost < 0 || typeof price !== "number" || !Number.isFinite(price) || price < 0) throw new Error("Specify both purchase and selling prices per base unit");
      return propose({ kind: "new_product", product_name, unit, unit_cost: cost, unit_price: price, quantity: pos(args["quantity"], "quantity") });
    }
    if (name === "propose_stock_in") {
      const id = str(args["product_id"], 64);
      if (!id) throw new Error("Invalid product");
      const { data, error } = await db.from("products").select("id, name").eq("id", id).maybeSingle();
      if (error || !data) throw new Error("Unknown product; use find_products");
      const quantity = pos(args["quantity"], "quantity");
      const cost = args["total_cost"] != null
        ? unitPriceFromLineTotal(pos(args["total_cost"], "total cost"), quantity)
        : args["unit_cost"] == null ? null : pos(args["unit_cost"], "cost");
      return propose({ kind: "stock_in", product_id: data.id, product_name: data.name, quantity, unit_cost: cost });
    }
    if (name === "confirm_operation" || name === "cancel_operation") {
      const op = operations.get(String(args["operation_id"]));
      if (!op) return { error: "Unknown operation_id" };
      if (op.status !== "awaiting_confirmation") return { operation_id: op.id, status: op.status, record_id: op.record_id ?? null, note: "Already handled; not repeated." };
      if (name === "cancel_operation") {
        op.status = "cancelled";
        onUpdate({ operation: { ...op } });
        return { operation_id: op.id, status: op.status };
      }
      op.status = "executing"; // claimed synchronously, so a retry cannot run it twice
      onUpdate({ operation: { ...op } });
      try {
        op.record_id = String(await execute(op));
        op.status = "succeeded";
      } catch (e) {
        op.status = "failed";
        op.error = e instanceof Error ? e.message : "Save failed";
      }
      onUpdate({ operation: { ...op } });
      return { operation_id: op.id, status: op.status, record_id: op.record_id ?? null, error: op.error ?? null, next_step: op.status === "succeeded" ? "Say only that it is recorded (ተመዝግቧል). Do not repeat details or ask what else to do." : "Say in one short sentence that it was not saved." };
    }
    throw new Error("Unsupported backend tool");
  }

  return { run, setUserSpeech };
}

/** Products whose spoken aliases contain the query (or vice versa), ignoring case and spaces. */
export function matchAliases<T extends { aliases?: string[] | null }>(products: T[], query: string): T[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const q = norm(query);
  if (!q) return [];
  return products.filter((p) => (p.aliases ?? []).some((a) => { const n = norm(a); return n && (n.includes(q) || q.includes(n)); }));
}

/** Current product and customer names, given to the live model so it hears them correctly. */
export function vocabularyText(products: string[], customers: string[], maxChars = 6000): string {
  const clean = (list: string[]) => [...new Set(list.map((n) => n.trim()).filter(Boolean))];
  const join = (label: string, list: string[], budget: number) => {
    let out = "";
    for (const n of list) {
      if (out.length + n.length + 2 > budget) break;
      out += (out ? ", " : "") + n;
    }
    return out ? `${label}: ${out}` : "";
  };
  const half = Math.floor(maxChars / 2);
  const parts = [join("Products in this shop", clean(products), half), join("Customers of this shop", clean(customers), half)].filter(Boolean);
  if (!parts.length) return "";
  return `\n\nShop vocabulary (exact spellings). When the speaker says something that sounds like one of these names, even with a different pronunciation or spelling, treat it as that name and use the exact spelling when calling tools.\n${parts.join("\n")}`;
}

export async function loadShopVocabulary(db: Db): Promise<string> {
  const [p, c] = await Promise.all([
    db.from("products").select("name, aliases").order("name").limit(400),
    db.from("customers").select("name").order("name").limit(400),
  ]);
  return vocabularyText(
    (p.data ?? []).map((r: { name: string; aliases: string[] | null }) => (r.aliases?.length ? `${r.name} (said as: ${r.aliases.join(" / ")})` : r.name)),
    (c.data ?? []).map((r: { name: string }) => r.name),
  );
}
