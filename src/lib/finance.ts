export type PaymentMethod = "cash" | "telebirr" | "bank" | "credit";
export type ReceiveMethod = Exclude<PaymentMethod, "credit">;

export const PAYMENT_METHODS: PaymentMethod[] = ["cash", "telebirr", "bank", "credit"];
export const RECEIVE_METHODS: ReceiveMethod[] = ["cash", "telebirr", "bank"];
export const EXPENSE_CATEGORIES = [
  "rent",
  "utilities",
  "salaries",
  "transport",
  "supplies",
  "tax",
  "phone",
  "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type ItemLike = { quantity: number | string; unit_price: number | string; unit_cost: number | string };
export type SaleLike = {
  sale_date: string;
  payment_method: string;
  customer_id: string | null;
  sale_items: ItemLike[];
};
export type PaymentLike = { customer_id: string; amount: number | string; paid_on: string };
export type ExpenseLike = { amount: number | string; expense_date: string; category?: string };

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: number | string) => Number(v) || 0;

export function itemsRevenue(items: ItemLike[]) {
  return round2(items.reduce((s, i) => s + num(i.quantity) * num(i.unit_price), 0));
}

export function itemsCost(items: ItemLike[]) {
  return round2(items.reduce((s, i) => s + num(i.quantity) * num(i.unit_cost), 0));
}

export function saleProfit(sale: Pick<SaleLike, "sale_items">) {
  return round2(itemsRevenue(sale.sale_items) - itemsCost(sale.sale_items));
}

export type DaySummary = {
  revenue: number;
  cost: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  debtCollected: number;
  salesCount: number;
  byMethod: Record<PaymentMethod, number>;
};

/**
 * Revenue counts every sale made on the day, including credit sales.
 * Net profit = revenue − cost of the items sold − expenses of the day.
 * Debt collected is money received back for earlier credit sales (not revenue again).
 */
export function summarize(
  sales: SaleLike[],
  expenses: ExpenseLike[],
  payments: PaymentLike[],
): DaySummary {
  const byMethod: Record<PaymentMethod, number> = { cash: 0, telebirr: 0, bank: 0, credit: 0 };
  let revenue = 0;
  let cost = 0;
  for (const s of sales) {
    const r = itemsRevenue(s.sale_items);
    revenue += r;
    cost += itemsCost(s.sale_items);
    const m = s.payment_method as PaymentMethod;
    if (m in byMethod) byMethod[m] = round2(byMethod[m] + r);
  }
  const exp = expenses.reduce((s, e) => s + num(e.amount), 0);
  const collected = payments.reduce((s, p) => s + num(p.amount), 0);
  revenue = round2(revenue);
  cost = round2(cost);
  const grossProfit = round2(revenue - cost);
  return {
    revenue,
    cost,
    grossProfit,
    expenses: round2(exp),
    netProfit: round2(grossProfit - exp),
    debtCollected: round2(collected),
    salesCount: sales.length,
    byMethod,
  };
}

export type CustomerBalance = {
  customerId: string;
  creditTotal: number;
  paid: number;
  balance: number;
  profit: number;
};

/** Debt = all credit sales to the customer − everything they have paid back. */
export function customerBalances(
  customerIds: string[],
  sales: SaleLike[],
  payments: PaymentLike[],
): Record<string, CustomerBalance> {
  const out: Record<string, CustomerBalance> = {};
  for (const id of customerIds) {
    out[id] = { customerId: id, creditTotal: 0, paid: 0, balance: 0, profit: 0 };
  }
  for (const s of sales) {
    if (s.payment_method !== "credit" || !s.customer_id) continue;
    const row = out[s.customer_id];
    if (!row) continue;
    row.creditTotal = round2(row.creditTotal + itemsRevenue(s.sale_items));
    row.profit = round2(row.profit + saleProfit(s));
  }
  for (const p of payments) {
    const row = out[p.customer_id];
    if (!row) continue;
    row.paid = round2(row.paid + num(p.amount));
  }
  for (const row of Object.values(out)) {
    row.balance = round2(row.creditTotal - row.paid);
  }
  return out;
}

export function totalsByCategory(expenses: ExpenseLike[]) {
  const out: Record<string, number> = {};
  for (const e of expenses) {
    const k = e.category ?? "other";
    out[k] = round2((out[k] ?? 0) + num(e.amount));
  }
  return out;
}

export type StockStatus = "ok" | "low" | "out";
/** Stock at or below zero is out; at or below the alert level (when set) is low. */
export function stockStatus(stock: number | string, alertAt: number | string): StockStatus {
  const s = Number(stock);
  const a = Number(alertAt);
  if (s <= 0) return "out";
  if (a > 0 && s <= a) return "low";
  return "ok";
}

/** Line total for a weighed or counted item, rounded to cents. */
export function lineTotal(amount: number | string, unitPrice: number | string) {
  return Math.round(Number(amount) * Number(unitPrice) * 100) / 100;
}

export type AccountLike = { id: string; opening_balance: number | string };
export type AccountTxnLike = { account_id: string; direction: string; amount: number | string; txn_date: string };
export type AccountDay = { accountId: string; opening: number; inflow: number; outflow: number; closing: number; current: number };

/**
 * Per-account report for one day: opening = starting balance + all movements before the day,
 * closing = opening + money in − money out on the day, current = balance after every movement.
 */
export function accountDayReport(accounts: AccountLike[], txns: AccountTxnLike[], date: string): Record<string, AccountDay> {
  const out: Record<string, AccountDay> = {};
  for (const a of accounts) {
    const o = num(a.opening_balance);
    out[a.id] = { accountId: a.id, opening: o, inflow: 0, outflow: 0, closing: o, current: o };
  }
  for (const t of txns) {
    const row = out[t.account_id];
    if (!row) continue;
    const signed = t.direction === "in" ? num(t.amount) : -num(t.amount);
    row.current = round2(row.current + signed);
    if (t.txn_date < date) row.opening = round2(row.opening + signed);
    else if (t.txn_date === date) {
      if (signed > 0) row.inflow = round2(row.inflow + signed);
      else row.outflow = round2(row.outflow - signed);
    }
  }
  for (const r of Object.values(out)) r.closing = round2(r.opening + r.inflow - r.outflow);
  return out;
}

/** Convert a bulk purchase (e.g. 3 sacks × 50 kg at 4,500 Br each) into retail units and a per-unit cost. */
export function bulkToRetail(packs: number, unitsPerPack: number, pricePerPack: number) {
  const quantity = round2(packs * unitsPerPack);
  const unitCost = unitsPerPack > 0 ? round2(pricePerPack / unitsPerPack) : 0;
  return { quantity, unitCost, totalCost: round2(packs * pricePerPack) };
}

/** Credit limit check: null/0 limit means unlimited. Allowed when balance + new credit stays within the limit. */
export function creditLimitCheck(balance: number, limit: number | string | null | undefined, newCredit = 0) {
  const l = Number(limit) || 0;
  if (l <= 0) return { hasLimit: false, allowed: true, remaining: Infinity, over: false };
  const after = round2(balance + newCredit);
  return { hasLimit: true, allowed: after <= l, remaining: round2(l - balance), over: balance > l };
}

export type ExpiryStatus = "expired" | "soon" | "ok" | "none";
/** Expired on or before today; "soon" within the next 7 days. */
export function expiryStatus(expiry: string | null | undefined, today: string, soonDays = 7): ExpiryStatus {
  if (!expiry) return "none";
  const days = Math.round((Date.parse(expiry) - Date.parse(today)) / 86400000);
  if (days < 0) return "expired";
  if (days <= soonDays) return "soon";
  return "ok";
}
