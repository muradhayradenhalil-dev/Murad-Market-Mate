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

export type ItemLike = { quantity: number | string; unit_price: number | string; unit_cost: number | string; quantity_precise?: number | string | null; line_total_birr?: number | string | null };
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
  return round2(items.reduce((s, i) => s + (i.line_total_birr == null ? num(i.quantity_precise ?? i.quantity) * num(i.unit_price) : num(i.line_total_birr)), 0));
}

export function itemsCost(items: ItemLike[]) {
  return round2(items.reduce((s, i) => s + num(i.quantity_precise ?? i.quantity) * num(i.unit_cost), 0));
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
  corrections: { id: string; balance_adjustment?: number | string | null }[] = [],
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
    row.balance = round2(row.creditTotal - row.paid + Number(corrections.find((c) => c.id === row.customerId)?.balance_adjustment ?? 0));
  }
  return out;
}

export type DebtSaleItemLike = ItemLike & { id: string; item_name: string; item_name_am?: string | null; created_at: string };
export type DebtSaleLike = Omit<SaleLike, "sale_items"> & { id: string; created_at: string; sale_items: DebtSaleItemLike[] };
export type DebtPaymentLike = PaymentLike & { id: string; created_at: string };
export type CustomerDebtItem = {
  itemId: string;
  saleId: string;
  date: string;
  createdAt: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  paid: number;
  remaining: number;
  status: "unpaid" | "partial" | "paid";
};

/**
 * Itemized credit ledger. Customer payments settle the oldest items first, so
 * partial and full payments leave a concrete remaining amount on every item.
 */
export function customerDebtItems(
  customerId: string,
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  correction: { balance_adjustment?: number | string | null; balance_adjusted_on?: string | null } = {},
): CustomerDebtItem[] {
  const relevantSales = sales
    .filter((s) => s.payment_method === "credit" && s.customer_id === customerId)
    .sort((a, z) => (a.sale_date + a.created_at + a.id).localeCompare(z.sale_date + z.created_at + z.id));
  const adjustment = Number(correction.balance_adjustment ?? 0);
  if (adjustment > 0) {
    const date = correction.balance_adjusted_on ?? "9999-12-31";
    relevantSales.push({ id: "balance-correction", sale_date: date, created_at: date, payment_method: "credit", customer_id: customerId, sale_items: [{ id: "balance-correction", item_name: "", created_at: date, quantity: 1, unit_price: adjustment, unit_cost: 0 }] });
    relevantSales.sort((a, z) => (a.sale_date + a.created_at + a.id).localeCompare(z.sale_date + z.created_at + z.id));
  }
  let paymentLeft = round2(
    payments
      .filter((p) => p.customer_id === customerId)
      .reduce((sum, p) => sum + num(p.amount), Math.max(0, -adjustment)),
  );
  const out: CustomerDebtItem[] = [];

  for (const sale of relevantSales) {
    const items = [...sale.sale_items].sort((a, z) => (a.created_at + a.id).localeCompare(z.created_at + z.id));
    for (const item of items) {
      const total = item.line_total_birr == null ? lineTotal(item.quantity_precise ?? item.quantity, item.unit_price) : Number(item.line_total_birr);
      const paid = round2(Math.min(total, Math.max(0, paymentLeft)));
      paymentLeft = round2(paymentLeft - paid);
      const remaining = round2(total - paid);
      out.push({
        itemId: item.id,
        saleId: sale.id,
        date: sale.sale_date,
        createdAt: sale.created_at,
        itemName: item.item_name,
        quantity: Number(item.quantity_precise ?? item.quantity),
        unitPrice: Number(item.unit_price),
        total,
        paid,
        remaining,
        status: remaining <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid",
      });
    }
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

/** Unit price when the owner states the total for a line ("two for 190 Br"); prices are stored to the cent. */
/** Amount-based sales use three-decimal base quantities, matching stock precision. */
export function saleFromAmount(amount: number, price: number, unitsPerBulk = 1) {
  if (![amount, price, unitsPerBulk].every((n) => Number.isFinite(n) && n > 0)) throw new Error("Amount, price and package quantity must be above zero");
  const quantity = Math.round((amount / price) * unitsPerBulk * 1000) / 1000;
  if (quantity <= 0) throw new Error("Quantity is below the supported stock precision");
  return { quantity, unit_price: price / unitsPerBulk, line_total_birr: round2(amount) };
}

export function unitPriceFromLineTotal(total: number, quantity: number) {
  if (!(quantity > 0)) throw new Error("Quantity must be above zero");
  return round2(total / quantity);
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

export type BatchIn = { id: string; quantity: number | string; unit_cost: number | string | null; date: string; expiry_date?: string | null };
export type BatchSale = { quantity: number | string; unit_price: number | string; quantity_precise?: number | string | null; line_total_birr?: number | string | null };
export type BatchProfit = { id: string; date: string; expiry_date: string | null; received: number; sold: number; left: number; unitCost: number; revenue: number; cost: number; profit: number };

/**
 * Profit per delivery batch, first-in first-out: sales (in time order) use up the oldest batch first.
 * Revenue = sold qty × that sale's price; cost = sold qty × the batch's cost per unit.
 */
export function batchProfits(batches: BatchIn[], sales: BatchSale[]): BatchProfit[] {
  const rows = batches.map((b) => ({
    id: b.id,
    date: b.date,
    expiry_date: b.expiry_date ?? null,
    received: num(b.quantity),
    sold: 0,
    left: num(b.quantity),
    unitCost: num(b.unit_cost ?? 0),
    revenue: 0,
    cost: 0,
    profit: 0,
  }));
  let i = 0;
  for (const s of sales) {
    let q = num(s.quantity_precise ?? s.quantity);
    const price = s.line_total_birr != null && q > 0 ? Number(s.line_total_birr) / q : num(s.unit_price);
    while (q > 1e-9 && i < rows.length) {
      const r = rows[i]!;
      const take = Math.min(q, r.left);
      r.sold += take;
      r.left -= take;
      r.revenue += take * price;
      q -= take;
      if (r.left <= 1e-9) i++;
    }
  }
  return rows.map((r) => {
    const cost = round2(r.sold * r.unitCost);
    const revenue = round2(r.revenue);
    return { ...r, sold: round2(r.sold), left: round2(r.left), revenue, cost, profit: round2(revenue - cost) };
  });
}

export type CategoryRow = {
  category: string;
  productCount: number;
  stockValue: number;
  revenue: number;
  cost: number;
  profit: number;
  byMethod: Record<PaymentMethod, number>;
};
/**
 * Per-category totals. Sales are linked to a category through the product they were sold as;
 * profit = revenue − cost of the items sold (negative = loss); stock value = remaining stock × cost.
 * Products with no category are grouped under "".
 */
export function categoryReport(
  products: { id: string; category: string | null; stock: number | string; unit_cost: number | string }[],
  items: (ItemLike & { product_id: string | null; payment_method: string })[],
): CategoryRow[] {
  const map = new Map<string, CategoryRow>();
  const catOf = new Map<string, string>();
  const row = (c: string) => {
    let r = map.get(c);
    if (!r) {
      r = { category: c, productCount: 0, stockValue: 0, revenue: 0, cost: 0, profit: 0, byMethod: { cash: 0, telebirr: 0, bank: 0, credit: 0 } };
      map.set(c, r);
    }
    return r;
  };
  for (const p of products) {
    const c = p.category?.trim() || "";
    catOf.set(p.id, c);
    const r = row(c);
    r.productCount++;
    r.stockValue = round2(r.stockValue + Math.max(num(p.stock), 0) * num(p.unit_cost));
  }
  for (const i of items) {
    if (!i.product_id || !catOf.has(i.product_id)) continue;
    const r = row(catOf.get(i.product_id)!);
    const rev = i.line_total_birr == null ? num(i.quantity_precise ?? i.quantity) * num(i.unit_price) : num(i.line_total_birr);
    r.revenue = round2(r.revenue + rev);
    r.cost = round2(r.cost + num(i.quantity_precise ?? i.quantity) * num(i.unit_cost));
    const m = i.payment_method as PaymentMethod;
    if (m in r.byMethod) r.byMethod[m] = round2(r.byMethod[m] + rev);
  }
  const out = [...map.values()].map((r) => ({ ...r, profit: round2(r.revenue - r.cost) }));
  return out.sort((a, b) => (a.category === "" ? 1 : b.category === "" ? -1 : a.category.localeCompare(b.category)));
}

export type SupplierEntryLike = { supplier_id: string; kind: string; amount: number | string };
/** Per supplier: delivered (what we owe for goods received), paid, and balance = delivered − paid (positive = we still owe). */
export function supplierBalances(entries: SupplierEntryLike[]) {
  const out = new Map<string, { delivered: number; paid: number; balance: number }>();
  for (const e of entries) {
    const r = out.get(e.supplier_id) ?? { delivered: 0, paid: 0, balance: 0 };
    if (e.kind === "delivery") r.delivered = round2(r.delivered + num(e.amount));
    else if (e.kind === "payment") r.paid = round2(r.paid + num(e.amount));
    r.balance = round2(r.delivered - r.paid);
    out.set(e.supplier_id, r);
  }
  return out;
}

export type EqubEntryLike = { group_id: string; kind: string; amount: number | string };
/**
 * Equb (ROSCA) per group: paid in = all contributions, received = payouts taken,
 * pot = contribution × members (one round's payout), net = received − paid in
 * (positive = the shop has taken more than it has put in, i.e. still owes future contributions).
 */
export function equbSummary(group: { id: string; contribution: number | string; members: number | string }, entries: EqubEntryLike[]) {
  let paid = 0;
  let received = 0;
  let rounds = 0;
  for (const e of entries) {
    if (e.group_id !== group.id) continue;
    if (e.kind === "contribution") { paid += num(e.amount); rounds++; }
    else if (e.kind === "payout") received += num(e.amount);
  }
  const members = Math.max(1, Math.floor(num(group.members)));
  const pot = round2(num(group.contribution) * members);
  const totalDue = pot; // one contribution per round, `members` rounds
  return {
    paid: round2(paid),
    received: round2(received),
    rounds,
    pot,
    remainingToPay: round2(Math.max(totalDue - paid, 0)),
    net: round2(received - paid),
  };
}

export type LoanLike = { id: string; amount: number | string; due_on: string | null };
export type LoanRepaymentLike = { loan_id: string; amount: number | string };
export type LoanStatus = "unpaid" | "partial" | "repaid" | "overdue";
/** Principal-only loans remain separate from sales revenue and customer credit. */
export function loanSummary(loan: LoanLike, repayments: LoanRepaymentLike[], today: string) {
  const lent = num(loan.amount);
  const paid = round2(repayments.filter((r) => r.loan_id === loan.id).reduce((sum, r) => sum + num(r.amount), 0));
  const balance = round2(Math.max(lent - paid, 0));
  const status: LoanStatus = balance === 0 ? "repaid" : loan.due_on && loan.due_on < today ? "overdue" : paid > 0 ? "partial" : "unpaid";
  return { lent, paid, balance, status };
}

/** Next date a fixed expense is due, and whether it is due on `today` (ISO dates). Never recorded = due now. */
export function fixedExpenseDue(lastRecorded: string | null | undefined, frequency: string, today: string) {
  if (!lastRecorded) return { next: today, due: true };
  const d = new Date(`${lastRecorded}T00:00:00Z`);
  if (frequency === "daily") d.setUTCDate(d.getUTCDate() + 1);
  else if (frequency === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  const next = d.toISOString().slice(0, 10);
  return { next, due: next <= today };
}

export type UpcomingPayment = {
  kind: "fixed" | "equb"; id: string; name: string; amount: number; next: string;
  status: "overdue" | "today" | "soon"; accountId: string | null;
};
/**
 * Fixed expenses and Equb contributions due within `withinDays` of today (overdue included), soonest first.
 * Fixed: next = last recorded + frequency (never recorded = today). Equb: next = last contribution + frequency,
 * or the group's start date before any contribution.
 */
export function upcomingPayments(
  fixed: { id: string; name: string; amount: number | string; frequency: string; last_recorded_on: string | null; account_id: string | null }[],
  groups: { id: string; name: string; contribution: number | string; frequency: string; start_date: string }[],
  entries: { group_id: string; kind: string; entry_date: string; account_id?: string | null }[],
  today: string,
  withinDays = 3,
): UpcomingPayment[] {
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + withinDays);
  const lim = limit.toISOString().slice(0, 10);
  const status = (next: string): UpcomingPayment["status"] => (next < today ? "overdue" : next === today ? "today" : "soon");
  const out: UpcomingPayment[] = [];
  for (const f of fixed) {
    const next = fixedExpenseDue(f.last_recorded_on, f.frequency, today).next;
    if (next <= lim) out.push({ kind: "fixed", id: f.id, name: f.name, amount: Number(f.amount), next, status: status(next), accountId: f.account_id });
  }
  for (const g of groups) {
    const contribs = entries.filter((e) => e.group_id === g.id && e.kind === "contribution").sort((a, b) => b.entry_date.localeCompare(a.entry_date));
    const last = contribs[0];
    const next = last ? fixedExpenseDue(last.entry_date, g.frequency, today).next : g.start_date;
    if (next <= lim) out.push({ kind: "equb", id: g.id, name: g.name, amount: Number(g.contribution), next, status: status(next), accountId: last?.account_id ?? null });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}

/** Dashboard overview of stock (value at cost, low/out counts) and Equb money (all contributions paid in, payouts received). */
export function shopOverview(
  products: { stock: number | string; unit_cost: number | string; low_stock_alert: number | string }[],
  equbEntries: { kind: string; amount: number | string }[],
) {
  let stockValue = 0, low = 0, out = 0, equbPaid = 0, equbReceived = 0;
  for (const p of products) {
    stockValue += Math.max(num(p.stock), 0) * num(p.unit_cost);
    const s = stockStatus(p.stock, p.low_stock_alert);
    if (s === "out") out++;
    else if (s === "low") low++;
  }
  for (const e of equbEntries) {
    if (e.kind === "contribution") equbPaid += num(e.amount);
    else if (e.kind === "payout") equbReceived += num(e.amount);
  }
  return { stockValue: round2(stockValue), low, out, equbPaid: round2(equbPaid), equbReceived: round2(equbReceived) };
}

/** Profit & loss for a period: revenue − cost of items sold = gross; gross − expenses = net. */
export function profitAndLoss(sales: SaleLike[], expenses: ExpenseLike[]) {
  const s = summarize(sales, expenses, []);
  const byCategory = Object.entries(totalsByCategory(expenses)).sort((a, b) => b[1] - a[1]);
  const margin = s.revenue > 0 ? round2((s.netProfit / s.revenue) * 100) : 0;
  return { revenue: s.revenue, cost: s.cost, grossProfit: s.grossProfit, expenses: s.expenses, netProfit: s.netProfit, margin, byCategory, salesCount: s.salesCount };
}

export type ProfitBoxEntryLike = { venture_id: string | null; kind: string; amount: number | string };
/**
 * Profit box: set_aside adds, withdraw and invest remove, return adds back.
 * A venture's capital = invested + income − expense − returned; its profit = income − expense.
 * None of this touches shop revenue, expenses or net profit.
 */
export function profitBoxSummary(entries: ProfitBoxEntryLike[]) {
  let box = 0;
  const ventures: Record<string, { invested: number; income: number; expense: number; returned: number; profit: number; capital: number }> = {};
  for (const e of entries) {
    const a = num(e.amount);
    if (e.kind === "set_aside") box += a;
    else if (e.kind === "withdraw") box -= a;
    else if (e.venture_id) {
      const v = (ventures[e.venture_id] ??= { invested: 0, income: 0, expense: 0, returned: 0, profit: 0, capital: 0 });
      if (e.kind === "invest") { v.invested += a; box -= a; }
      else if (e.kind === "return") { v.returned += a; box += a; }
      else if (e.kind === "venture_income") v.income += a;
      else if (e.kind === "venture_expense") v.expense += a;
    }
  }
  for (const v of Object.values(ventures)) {
    v.invested = round2(v.invested); v.income = round2(v.income); v.expense = round2(v.expense); v.returned = round2(v.returned);
    v.profit = round2(v.income - v.expense);
    v.capital = round2(v.invested + v.income - v.expense - v.returned);
  }
  return { box: round2(box), ventures };
}

export type DatedItem = ItemLike & { product_id: string | null; date: string };
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * Forecast from the last `window` days (today included): average daily revenue and gross profit × horizon.
 * Trend compares that window with the window before it (null when the earlier window had no sales).
 */
export function revenueForecast(items: DatedItem[], today: string, window = 14, horizon = 30) {
  let recentRev = 0, recentProfit = 0, priorRev = 0;
  for (const i of items) {
    const age = daysBetween(i.date, today);
    const rev = i.line_total_birr == null ? num(i.quantity_precise ?? i.quantity) * num(i.unit_price) : num(i.line_total_birr);
    if (age >= 0 && age < window) { recentRev += rev; recentProfit += rev - num(i.quantity_precise ?? i.quantity) * num(i.unit_cost); }
    else if (age >= window && age < window * 2) priorRev += rev;
  }
  return {
    dailyRevenue: round2(recentRev / window),
    dailyProfit: round2(recentProfit / window),
    revenue: round2((recentRev / window) * horizon),
    profit: round2((recentProfit / window) * horizon),
    trendPct: priorRev > 0 ? round2(((recentRev - priorRev) / priorRev) * 100) : null,
  };
}

export type PricedProduct = { id: string; name: string; unit_price: number | string; unit_cost: number | string; stock: number | string; low_stock_alert: number | string };
export type PriceSuggestion = { id: string; name: string; current: number; suggested: number; reason: "lowMargin" | "highDemand" | "slowMoving"; recentQty: number; priorQty: number };

/**
 * Suggestions only; nothing changes prices automatically.
 * - Margin under 10% → cost + 15%.
 * - Sales up 25%+ on the earlier window while stock is at most 2× the alert level → +5%.
 * - Sales halved and stock over 3× the alert level → −5%, never below cost + 5%.
 * Suggested prices round up to whole Birr.
 */
export function priceSuggestions(products: PricedProduct[], items: DatedItem[], today: string, window = 14): PriceSuggestion[] {
  const recent: Record<string, number> = {}, prior: Record<string, number> = {};
  for (const i of items) {
    if (!i.product_id) continue;
    const age = daysBetween(i.date, today);
    if (age >= 0 && age < window) recent[i.product_id] = (recent[i.product_id] ?? 0) + num(i.quantity_precise ?? i.quantity);
    else if (age >= window && age < window * 2) prior[i.product_id] = (prior[i.product_id] ?? 0) + num(i.quantity_precise ?? i.quantity);
  }
  const out: PriceSuggestion[] = [];
  for (const p of products) {
    const price = num(p.unit_price), cost = num(p.unit_cost), stock = num(p.stock), alert = num(p.low_stock_alert);
    const r = recent[p.id] ?? 0, q = prior[p.id] ?? 0;
    if (price <= 0) continue;
    let suggested: number | null = null; let reason: PriceSuggestion["reason"] | null = null;
    if (cost > 0 && (price - cost) / price < 0.1) { suggested = Math.ceil(cost * 1.15); reason = "lowMargin"; }
    else if (q > 0 && r >= q * 1.25 && stock <= alert * 2) { suggested = Math.ceil(price * 1.05); reason = "highDemand"; }
    else if (q > 0 && r <= q * 0.5 && stock > alert * 3) { suggested = Math.max(Math.ceil(price * 0.95), Math.ceil(cost * 1.05)); reason = "slowMoving"; }
    if (suggested != null && reason && suggested !== price) out.push({ id: p.id, name: p.name, current: price, suggested, reason, recentQty: round2(r), priorQty: round2(q) });
  }
  return out;
}

type Amt = { amount: number | string };
/**
 * Money in and out for a period, beside the profit & loss. Supplier payments, Equb and loans move cash
 * but are not profit: item cost is already counted when goods sell, Equb is savings, a loan is lent principal.
 */
export function cashFlowSummary(input: {
  sales: SaleLike[];
  expenses: ExpenseLike[];
  debtPayments: Amt[];
  supplierEntries: (Amt & { kind: string })[];
  equbEntries: (Amt & { kind: string })[];
  loans: Amt[];
  loanRepayments: Amt[];
}) {
  const sum = (xs: Amt[]) => round2(xs.reduce((s, x) => s + num(x.amount), 0));
  const paidSales = input.sales.filter((s) => s.payment_method !== "credit");
  const salesIn = round2(paidSales.reduce((s, x) => s + itemsRevenue(x.sale_items), 0));
  const debtIn = sum(input.debtPayments);
  const equbIn = sum(input.equbEntries.filter((e) => e.kind === "payout"));
  const loanIn = sum(input.loanRepayments);
  const expensesOut = sum(input.expenses);
  const supplierOut = sum(input.supplierEntries.filter((e) => e.kind === "payment"));
  const equbOut = sum(input.equbEntries.filter((e) => e.kind === "contribution"));
  const loanOut = sum(input.loans);
  const moneyIn = round2(salesIn + debtIn + equbIn + loanIn);
  const moneyOut = round2(expensesOut + supplierOut + equbOut + loanOut);
  return { salesIn, debtIn, equbIn, loanIn, expensesOut, supplierOut, equbOut, loanOut, moneyIn, moneyOut, net: round2(moneyIn - moneyOut) };
}

// ---------- Credit aging, limit thresholds and installment plans ----------

export const AGING_BUCKETS = ["d0_30", "d31_60", "d61_90", "d90_plus"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** Age bracket of a debt dated `date` as seen on `today`. */
export function agingBucket(date: string, today: string): AgingBucket {
  const d = daysBetween(date, today);
  return d <= 30 ? "d0_30" : d <= 60 ? "d31_60" : d <= 90 ? "d61_90" : "d90_plus";
}

export type AgingCustomer = { id: string; name: string; balance: number; worst: AgingBucket; oldest: string; buckets: Record<AgingBucket, number> };

/**
 * Outstanding credit by age. Payments settle the oldest items first (customerDebtItems),
 * so what is left in each bracket is exactly what is still unpaid from that period.
 */
export function creditAgingReport(
  customers: { id: string; name: string; archived?: boolean; balance_adjustment?: number | string | null; balance_adjusted_on?: string | null }[],
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  today: string,
) {
  const salesBy = new Map<string, DebtSaleLike[]>();
  for (const s of sales) if (s.customer_id) salesBy.set(s.customer_id, [...(salesBy.get(s.customer_id) ?? []), s]);
  const paysBy = new Map<string, DebtPaymentLike[]>();
  for (const p of payments) paysBy.set(p.customer_id, [...(paysBy.get(p.customer_id) ?? []), p]);
  const totals: Record<AgingBucket, number> = { d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
  const rows: AgingCustomer[] = [];
  for (const c of customers) {
    if (c.archived) continue;
    const buckets: Record<AgingBucket, number> = { d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
    let oldest = "";
    for (const item of customerDebtItems(c.id, salesBy.get(c.id) ?? [], paysBy.get(c.id) ?? [], c)) {
      if (item.remaining <= 0) continue;
      // A correction without a date counts as today's debt.
      const date = item.date > today ? today : item.date;
      const b = agingBucket(date, today);
      buckets[b] = round2(buckets[b] + item.remaining);
      if (!oldest || date < oldest) oldest = date;
    }
    const balance = round2(AGING_BUCKETS.reduce((s, b) => s + buckets[b], 0));
    if (balance <= 0) continue;
    for (const b of AGING_BUCKETS) totals[b] = round2(totals[b] + buckets[b]);
    const worst = [...AGING_BUCKETS].reverse().find((b) => buckets[b] > 0) ?? "d0_30";
    rows.push({ id: c.id, name: c.name, balance, worst, oldest, buckets });
  }
  rows.sort((a, z) => (a.oldest + a.id).localeCompare(z.oldest + z.id));
  return { totals, total: round2(AGING_BUCKETS.reduce((s, b) => s + totals[b], 0)), customers: rows };
}

export type CreditLimitLevel = "none" | "ok" | "near" | "reached" | "over";

/** Threshold alert level: "near" from 80% of the limit, "reached" at it, "over" beyond it. */
export function creditLimitLevel(balance: number, limit: number | string | null | undefined, nearAt = 0.8): CreditLimitLevel {
  const l = Number(limit) || 0;
  if (l <= 0) return "none";
  if (balance > l) return "over";
  if (balance >= l) return "reached";
  return balance >= round2(l * nearAt) ? "near" : "ok";
}

export type InstallmentFrequency = "weekly" | "biweekly" | "monthly";
export type InstallmentRow = { due: string; amount: number; status: "overdue" | "due" | "upcoming" };

/** Date of installment number `k` (0-based); monthly plans keep the start day, clamped to month end. */
export function installmentDate(start: string, frequency: string, k: number) {
  const [y = 1970, m = 1, d = 1] = start.split("-").map(Number);
  if (frequency === "monthly") {
    const first = new Date(Date.UTC(y, m - 1 + k, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(d, last));
    return first.toISOString().slice(0, 10);
  }
  return new Date(Date.UTC(y, m - 1, d + k * (frequency === "biweekly" ? 14 : 7))).toISOString().slice(0, 10);
}

/**
 * Remaining repayment schedule, recalculated from the current balance. Payments made since the
 * plan started cover installments in order, so a partial payment shrinks the next installment
 * and a zero balance leaves no schedule (and so no reminders).
 */
export function installmentPlan(
  balance: number,
  plan: { installment_amount?: number | string | null; installment_frequency?: string | null; installment_start?: string | null },
  payments: { amount: number | string; paid_on: string }[],
  today: string,
  maxRows = 60,
) {
  const amount = num(plan.installment_amount ?? 0);
  const start = plan.installment_start;
  const frequency = plan.installment_frequency;
  if (!(amount > 0) || !start || !frequency || balance <= 0) return null;
  const paidSince = round2(payments.filter((p) => p.paid_on >= start).reduce((s, p) => s + num(p.amount), 0));
  let k = Math.floor(paidSince / amount + 1e-9);
  const first = round2(amount - (paidSince - k * amount));
  let left = round2(balance);
  const rows: InstallmentRow[] = [];
  while (left > 0 && rows.length < maxRows) {
    const amt = round2(Math.min(left, rows.length === 0 ? first : amount));
    const due = installmentDate(start, frequency, k);
    rows.push({ due, amount: amt, status: due < today ? "overdue" : due === today ? "due" : "upcoming" });
    left = round2(left - amt);
    k++;
  }
  const overdue = round2(rows.filter((r) => r.status === "overdue").reduce((s, r) => s + r.amount, 0));
  return { amount, frequency, rows, overdue, unscheduled: left };
}

/** Receipt money comes from the printed line total; pack sizes are never guessed. */
export function receiptBreakdown(input: { packs: number | null; unitsPerPack: number | null; quantity: number; lineTotal: number | null; unitCost: number | null }) {
  const valid = (n: number | null): n is number => n != null && Number.isFinite(n) && n > 0;
  const quantity = valid(input.packs) && valid(input.unitsPerPack) ? input.packs * input.unitsPerPack : input.quantity;
  const total = input.lineTotal != null && Number.isFinite(input.lineTotal) && input.lineTotal >= 0 ? input.lineTotal : null;
  const unitCost = quantity > 0 && total != null ? total / quantity : input.unitCost;
  return { quantity, unitCost, packCost: total != null && valid(input.packs) ? total / input.packs : null, needsPackSize: valid(input.packs) && !valid(input.unitsPerPack) };
}

export type OwnerSalesLineLike = { sale_id: string | null; item_id: string | null; customer_id: string | null; customer_name: string | null; item_name: string | null; quantity: number | null; selling_total: number | null; cost_total: number | null; profit: number | null };
/** Groups the same owner sales rows, not separate stored customer/item ledgers. */
export function ownerSalesTotals(lines: OwnerSalesLineLike[]) {
  const byItem = new Map<string, { name: string; quantity: number; revenue: number; cost: number; profit: number }>();
  const byCustomer = new Map<string, { id: string | null; name: string | null; revenue: number; cost: number; profit: number }>();
  let revenue = 0, cost = 0, profit = 0;
  for (const line of lines) {
    const r = Number(line.selling_total) || 0, c = Number(line.cost_total) || 0, p = Number(line.profit) || 0;
    revenue += r; cost += c; profit += p;
    const name = line.item_name ?? "";
    const item = byItem.get(name) ?? { name, quantity: 0, revenue: 0, cost: 0, profit: 0 };
    item.quantity += Number(line.quantity) || 0; item.revenue += r; item.cost += c; item.profit += p; byItem.set(name, item);
    const id = line.customer_id ?? "walk-in";
    const customer = byCustomer.get(id) ?? { id: line.customer_id, name: line.customer_name, revenue: 0, cost: 0, profit: 0 };
    customer.revenue += r; customer.cost += c; customer.profit += p; byCustomer.set(id, customer);
  }
  return { revenue: round2(revenue), cost: round2(cost), profit: round2(profit), salesCount: new Set(lines.map((l) => l.sale_id)).size,
    byItem: [...byItem.values()].map((x) => ({ ...x, revenue: round2(x.revenue), cost: round2(x.cost), profit: round2(x.profit) })),
    byCustomer: [...byCustomer.values()].map((x) => ({ ...x, revenue: round2(x.revenue), cost: round2(x.cost), profit: round2(x.profit) })) };
}

export type LedgerRow = {
  id: string;
  kind: "item" | "payment" | "correction";
  date: string | null;
  name: string;
  method: string | null;
  quantity: number;
  unitPrice: number;
  /** Signed: purchases and upward corrections add to the debt, payments reduce it. */
  amount: number;
  /** What the customer owes after this row. */
  balance: number;
};

/**
 * A customer's account in date order, like a paper ledger: one row per credit item,
 * one per payment, each carrying the running balance. Selling prices only — no cost or profit.
 */
export function customerLedger(
  customerId: string,
  sales: DebtSaleLike[],
  payments: (DebtPaymentLike & { method?: string | null })[],
  correction: { balance_adjustment?: number | string | null; balance_adjusted_on?: string | null } = {},
) {
  const drafts: (Omit<LedgerRow, "balance"> & { key: string })[] = [];
  for (const s of sales) {
    if (s.payment_method !== "credit" || s.customer_id !== customerId) continue;
    for (const i of s.sale_items) {
      const quantity = Number(i.quantity_precise ?? i.quantity);
      drafts.push({
        id: i.id,
        kind: "item",
        date: s.sale_date,
        name: i.item_name_am || i.item_name,
        method: null,
        quantity,
        unitPrice: num(i.unit_price),
        amount: i.line_total_birr == null ? lineTotal(quantity, i.unit_price) : Number(i.line_total_birr),
        key: `${s.sale_date}|${s.created_at}|0|${s.id}|${i.created_at}|${i.id}`,
      });
    }
  }
  for (const p of payments) {
    if (p.customer_id !== customerId) continue;
    drafts.push({
      id: p.id,
      kind: "payment",
      date: p.paid_on,
      name: "",
      method: p.method ?? null,
      quantity: 0,
      unitPrice: 0,
      amount: -num(p.amount),
      key: `${p.paid_on}|${p.created_at}|1|${p.id}`,
    });
  }
  const adjustment = round2(Number(correction.balance_adjustment ?? 0) || 0);
  if (adjustment !== 0) {
    const date = correction.balance_adjusted_on ?? null;
    drafts.push({
      id: "balance-correction",
      kind: "correction",
      date,
      name: "",
      method: null,
      quantity: 0,
      unitPrice: 0,
      amount: adjustment,
      // An undated correction goes last; a dated one closes its day.
      key: `${date ?? "9999-12-31"}|~`,
    });
  }
  drafts.sort((a, z) => (a.key < z.key ? -1 : a.key > z.key ? 1 : 0));
  let balance = 0;
  let purchases = 0;
  let paid = 0;
  const rows: LedgerRow[] = drafts.map(({ key: _key, ...row }) => {
    balance = round2(balance + row.amount);
    if (row.kind === "item") purchases = round2(purchases + row.amount);
    if (row.kind === "payment") paid = round2(paid - row.amount);
    return { ...row, balance };
  });
  return { rows, purchases, paid, balance };
}
