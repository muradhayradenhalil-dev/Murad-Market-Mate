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

/**
 * Rounds to `places` decimals the way the database does: exact halves go away from zero.
 * Plain Math.round(n * 100) / 100 turns 1.005 into 1.00, because 1.005 × 100 is 100.49999… in floating point.
 */
export function roundTo(n: number, places: number) {
  if (!Number.isFinite(n)) return n;
  const factor = 10 ** places;
  const scaled = Number((Math.abs(n) * factor).toPrecision(15));
  const rounded = Math.round(scaled) / factor;
  return n < 0 ? -rounded || 0 : rounded;
}
const round2 = (n: number) => roundTo(n, 2);
/** Stock and weighed quantities keep three decimals (grams of a kilo). */
export const roundQuantity = (n: number) => roundTo(n, 3);
const round3 = roundQuantity;
const num = (v: number | string) => Number(v) || 0;

export function itemsRevenue(items: ItemLike[]) {
  // Each line is rounded to the cent first, exactly as it is saved and as the customer ledger shows it.
  return round2(items.reduce((s, i) => s + (i.line_total_birr == null ? round2(num(i.quantity_precise ?? i.quantity) * num(i.unit_price)) : num(i.line_total_birr)), 0));
}

export function itemsCost(items: ItemLike[]) {
  return round2(items.reduce((s, i) => s + num(i.quantity_precise ?? i.quantity) * num(i.unit_cost), 0));
}

export function saleProfit(sale: Pick<SaleLike, "sale_items">) {
  return round2(itemsRevenue(sale.sale_items) - itemsCost(sale.sale_items));
}

/** Details use the sale-time prices, never current product costs, debt balances or payments. */
export function profitDetails(sales: SaleLike[], expenses: ExpenseLike[]) {
  const lines = sales.flatMap((sale) => sale.sale_items.map((item) => {
    const quantity = num(item.quantity_precise ?? item.quantity);
    // The line's revenue is what was charged: rounded to the cent before profit is worked out.
    const revenue = item.line_total_birr == null ? round2(quantity * num(item.unit_price)) : num(item.line_total_birr);
    const cost = quantity * num(item.unit_cost);
    return { item, quantity, sellingPrice: num(item.unit_price), costPrice: num(item.unit_cost),
      revenue, cost: round2(cost), profit: round2(revenue - cost) };
  }));
  const summary = summarize(sales, expenses, []);
  const lineProfit = round2(lines.reduce((sum, line) => sum + line.profit, 0));
  return { lines, summary, rounding: round2(summary.grossProfit - lineProfit) };
}

/** An empty cost is not a free item. Explicit zero is allowed for genuinely free goods. */
export function hasPurchaseCost(value: string) {
  return value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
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

export type PaymentAllocationLike = { payment_id: string; sale_item_id: string; amount: number | string };

/**
 * Itemized credit ledger. Money the owner applied to chosen items is counted on those items
 * first; every other payment settles the oldest open items, so partial and full payments
 * leave a concrete remaining amount on every item.
 */
export function customerDebtItems(
  customerId: string,
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  correction: { balance_adjustment?: number | string | null; balance_adjusted_on?: string | null } = {},
  allocations: PaymentAllocationLike[] = [],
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
  const myPayments = payments.filter((p) => p.customer_id === customerId);
  const paymentIds = new Set(myPayments.map((p) => p.id));
  const chosen = new Map<string, number>();
  for (const a of allocations) {
    if (paymentIds.has(a.payment_id)) chosen.set(a.sale_item_id, round2((chosen.get(a.sale_item_id) ?? 0) + num(a.amount)));
  }
  const rows = relevantSales.flatMap((sale) =>
    [...sale.sale_items]
      .sort((a, z) => (a.created_at + a.id).localeCompare(z.created_at + z.id))
      .map((item) => {
        const total = item.line_total_birr == null ? lineTotal(item.quantity_precise ?? item.quantity, item.unit_price) : Number(item.line_total_birr);
        return { sale, item, total, crossed: round2(Math.min(total, Math.max(0, chosen.get(item.id) ?? 0))) };
      }),
  );
  let paymentLeft = round2(
    Math.max(0, myPayments.reduce((sum, p) => sum + num(p.amount), Math.max(0, -adjustment)) - rows.reduce((sum, r) => sum + r.crossed, 0)),
  );
  return rows.map(({ sale, item, total, crossed }) => {
    const fifo = round2(Math.min(total - crossed, Math.max(0, paymentLeft)));
    paymentLeft = round2(paymentLeft - fifo);
    const paid = round2(crossed + fifo);
    const remaining = round2(total - paid);
    return {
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
    };
  });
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
  return round2(round3(Number(amount)) * round2(Number(unitPrice)));
}

/** Unit price when the owner states the total for a line ("two for 190 Br"); prices are stored to the cent. */
/** Amount-based sales use three-decimal base quantities, matching stock precision. */
export function saleFromAmount(amount: number, price: number, unitsPerBulk = 1) {
  if (![amount, price, unitsPerBulk].every((n) => Number.isFinite(n) && n > 0)) throw new Error("Amount, price and package quantity must be above zero");
  amount = round2(amount);
  price = round2(price);
  if (amount <= 0 || price <= 0) throw new Error("Amount and price must be at least one cent");
  const quantity = round3((amount / price) * unitsPerBulk);
  if (quantity <= 0) throw new Error("Quantity is below the supported stock precision");
  return { quantity, unit_price: price / unitsPerBulk, line_total_birr: round2(amount) };
}

export function unitPriceFromLineTotal(total: number, quantity: number) {
  quantity = round3(quantity);
  if (!(quantity > 0)) throw new Error("Quantity must be above zero");
  return round2(total / quantity);
}

export type AccountLike = { id: string; opening_balance: number | string };
export type AccountTxnLike = { account_id: string; direction: string; amount: number | string; txn_date: string; transfer_id?: string | null };
/** `moved…` is the part of the day's money in and out that only changed place between the shop's own accounts. */
export type AccountDay = { accountId: string; opening: number; inflow: number; outflow: number; closing: number; current: number; movedIn: number; movedOut: number };

/**
 * Per-account report for one day: opening = starting balance + all movements before the day,
 * closing = opening + money in − money out on the day, current = balance after every movement.
 */
export function accountDayReport(accounts: AccountLike[], txns: AccountTxnLike[], date: string): Record<string, AccountDay> {
  const out: Record<string, AccountDay> = {};
  for (const a of accounts) {
    const o = num(a.opening_balance);
    out[a.id] = { accountId: a.id, opening: o, inflow: 0, outflow: 0, closing: o, current: o, movedIn: 0, movedOut: 0 };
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
      if (t.transfer_id && signed > 0) row.movedIn = round2(row.movedIn + signed);
      if (t.transfer_id && signed < 0) row.movedOut = round2(row.movedOut - signed);
    }
  }
  for (const r of Object.values(out)) r.closing = round2(r.opening + r.inflow - r.outflow);
  return out;
}

/** The day for all accounts together. A transfer between them is neither money in nor money out of the shop. */
export function accountDayTotals(rows: AccountDay[]) {
  const sum = (pick: (r: AccountDay) => number) => round2(rows.reduce((s, r) => s + pick(r), 0));
  return { opening: sum((r) => r.opening), inflow: sum((r) => r.inflow - r.movedIn), outflow: sum((r) => r.outflow - r.movedOut), closing: sum((r) => r.closing), current: sum((r) => r.current) };
}

/** Compares a day's closing with the recorded balance (they differ only by entries dated later) and with the balance the bank itself shows. */
export function closingCheck(day: { closing: number; current: number }, real?: number | string | null) {
  const later = round2(day.current - day.closing);
  return { later, matches: later === 0, bankDifference: real == null ? null : round2(num(real) - day.closing) };
}

/** Convert a bulk purchase (e.g. 3 sacks × 50 kg at 4,500 Br each) into retail units and a per-unit cost. */
export function bulkToRetail(packs: number, unitsPerPack: number, pricePerPack: number) {
  const quantity = round3(packs * unitsPerPack);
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
    return { ...r, sold: round3(r.sold), left: round3(r.left), revenue, cost, profit: round2(revenue - cost) };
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
  else {
    // Same day next month, clamped to the month's last day (31 January → 28 February, not 3 March).
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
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
    // Only items that actually sell: nothing sold in either window means there is no demand to price against.
    if (price <= 0 || r + q <= 0) continue;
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

export const AGING_BUCKETS = ["under30", "d30_60", "over60"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** Age group of a debt dated `date` as seen on `today`: under 30 days, 30 to 60 days, over 60 days. */
export function agingBucket(date: string, today: string): AgingBucket {
  const d = daysBetween(date, today);
  return d < 30 ? "under30" : d <= 60 ? "d30_60" : "over60";
}

export type AgingCustomer = { id: string; name: string; balance: number; worst: AgingBucket; oldest: string; days: number; buckets: Record<AgingBucket, number> };

/**
 * Outstanding credit by age. Payments settle the oldest items first (customerDebtItems),
 * so what is left in each bracket is exactly what is still unpaid from that period.
 * Priority uses the oldest unpaid item's aging group, then the largest balance within it.
 */
export function creditAgingReport(
  customers: { id: string; name: string; archived?: boolean; balance_adjustment?: number | string | null; balance_adjusted_on?: string | null }[],
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  today: string,
  allocations: PaymentAllocationLike[] = [],
) {
  const salesBy = new Map<string, DebtSaleLike[]>();
  for (const s of sales) if (s.customer_id) salesBy.set(s.customer_id, [...(salesBy.get(s.customer_id) ?? []), s]);
  const paysBy = new Map<string, DebtPaymentLike[]>();
  for (const p of payments) paysBy.set(p.customer_id, [...(paysBy.get(p.customer_id) ?? []), p]);
  const totals: Record<AgingBucket, number> = { under30: 0, d30_60: 0, over60: 0 };
  const rows: AgingCustomer[] = [];
  for (const c of customers) {
    if (c.archived) continue;
    const buckets: Record<AgingBucket, number> = { under30: 0, d30_60: 0, over60: 0 };
    let oldest = "";
    for (const item of customerDebtItems(c.id, salesBy.get(c.id) ?? [], paysBy.get(c.id) ?? [], c, allocations)) {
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
    const worst = [...AGING_BUCKETS].reverse().find((b) => buckets[b] > 0) ?? "under30";
    rows.push({ id: c.id, name: c.name, balance, worst, oldest, days: Math.max(0, daysBetween(oldest, today)), buckets });
  }
  const rank = (b: AgingBucket) => AGING_BUCKETS.indexOf(b);
  rows.sort((a, z) => rank(z.worst) - rank(a.worst) || z.balance - a.balance || z.days - a.days || a.name.localeCompare(z.name) || a.id.localeCompare(z.id));
  return { totals, total: round2(AGING_BUCKETS.reduce((s, b) => s + totals[b], 0)), customers: rows };
}

/** Dashboard warnings remain visible throughout the five days before a debt enters the 30-day group. */
export function creditAgeWarnings(report: { customers: AgingCustomer[] }) {
  return report.customers.filter((c) => c.days >= 25 && c.days < 30);
}

/** Overdue credit for the Dashboard: debt 30 days or older, or past the customer's agreed date. Each customer counts once. */
export function overdueCredit(report: { customers: AgingCustomer[] }, pastDueIds: Iterable<string> = []) {
  const past = new Set(pastDueIds);
  const customers = report.customers.filter((c) => c.worst !== "under30" || past.has(c.id));
  return { customers, count: customers.length, total: round2(customers.reduce((s, c) => s + c.balance, 0)) };
}

/** The daily notification job alerts once, on day 25, rather than repeating for all five dashboard days. */
export function creditAgePushAlerts(report: { customers: AgingCustomer[] }) {
  return creditAgeWarnings(report).filter((c) => c.days === 25);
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

// ---------- Customer reliability, payment promises and the weekly credit summary ----------

export const RELIABILITY_TAGS = ["reliable", "regular", "slow"] as const;
export type ReliabilityTag = (typeof RELIABILITY_TAGS)[number];
export type Reliability = { tag: ReliabilityTag; auto: ReliabilityTag; manual: boolean; paid: number; onTimeShare: number | null; oldestOpenDays: number; /** Of the last three credits that were settled or are past 30 days: how many were settled within 30 days. */ recent: { onTime: number; total: number } };

/**
 * Payment behaviour from history. Each payment settles the customer's oldest debt; money that
 * arrives within 30 days of the purchase counts as on time.
 *  - Slow: something has been unpaid for over 60 days, or under 60% of what they paid was on time.
 *  - Reliable: nothing unpaid for 30 days or more and at least 90% of what they paid was on time.
 *  - Regular: everyone else, including customers with no payments yet.
 * A tag the owner sets by hand always wins.
 */
export function customerReliability(
  customerId: string,
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  today: string,
  override?: string | null,
): Reliability {
  const debts = customerDebtItems(customerId, sales, []).map((i) => ({ sale: i.saleId, date: i.date, left: i.total, settled: "" }));
  const pays = payments
    .filter((p) => p.customer_id === customerId)
    .sort((a, z) => (a.paid_on + a.created_at + a.id).localeCompare(z.paid_on + z.created_at + z.id));
  let paid = 0;
  let onTime = 0;
  let k = 0;
  for (const p of pays) {
    let left = num(p.amount);
    while (left > 0.004 && k < debts.length) {
      const d = debts[k];
      if (!d) break;
      const part = Math.min(left, d.left);
      d.left = round2(d.left - part);
      left = round2(left - part);
      paid += part;
      if (daysBetween(d.date, p.paid_on) <= 30) onTime += part;
      if (d.left <= 0) {
        d.settled = p.paid_on;
        k++;
      }
    }
  }
  const open = debts.filter((d) => d.left > 0)[0];
  const oldestOpenDays = open ? Math.max(0, daysBetween(open.date, today)) : 0;
  const onTimeShare = paid > 0 ? onTime / paid : null;
  const auto: ReliabilityTag =
    oldestOpenDays > 60 || (onTimeShare != null && onTimeShare < 0.6)
      ? "slow"
      : oldestOpenDays < 30 && onTimeShare != null && onTimeShare >= 0.9
        ? "reliable"
        : "regular";
  const credits = new Map<string, { date: string; settled: string | null }>();
  for (const d of debts) {
    const c = credits.get(d.sale) ?? { date: d.date, settled: "" };
    c.settled = c.settled === null || d.left > 0 ? null : d.settled > c.settled ? d.settled : c.settled;
    credits.set(d.sale, c);
  }
  const judged = [...credits.values()].filter((c) => c.settled !== null || daysBetween(c.date, today) > 30).slice(-3);
  const recent = { onTime: judged.filter((c) => c.settled !== null && daysBetween(c.date, c.settled) <= 30).length, total: judged.length };
  const manual = override === "reliable" || override === "regular" || override === "slow";
  return { tag: manual ? override : auto, auto, manual, paid: round2(paid), onTimeShare, oldestOpenDays, recent };
}

export type ReliabilityReason = { key: "why_manual" | "why_unpaid" | "why_none" | "why_streak" | "why_streak1" | "why_share"; n: number };

/** The one fact that decided the label, for a single line under it. */
export function reliabilityReason(r: Reliability): ReliabilityReason {
  if (r.manual) return { key: "why_manual", n: 0 };
  if (r.oldestOpenDays > 60 || (r.tag === "regular" && r.oldestOpenDays >= 30)) return { key: "why_unpaid", n: r.oldestOpenDays };
  if (r.onTimeShare == null) return { key: "why_none", n: 0 };
  if (r.tag === "reliable" && r.recent.total > 0 && r.recent.onTime === r.recent.total) return { key: r.recent.total === 1 ? "why_streak1" : "why_streak", n: r.recent.total };
  return { key: "why_share", n: Math.round(r.onTimeShare * 100) };
}

/** Tags for a whole customer list, grouping the records once. */
export function reliabilityByCustomer(
  customers: { id: string; reliability_override?: string | null }[],
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  today: string,
): Record<string, Reliability> {
  const salesBy = new Map<string, DebtSaleLike[]>();
  for (const s of sales) if (s.customer_id) salesBy.set(s.customer_id, [...(salesBy.get(s.customer_id) ?? []), s]);
  const paysBy = new Map<string, DebtPaymentLike[]>();
  for (const p of payments) paysBy.set(p.customer_id, [...(paysBy.get(p.customer_id) ?? []), p]);
  const out: Record<string, Reliability> = {};
  for (const c of customers) out[c.id] = customerReliability(c.id, salesBy.get(c.id) ?? [], paysBy.get(c.id) ?? [], today, c.reliability_override);
  return out;
}

export type PromiseLike_ = { id: string; customer_id: string; amount: number | string; promised_on: string; made_on: string };
export type PromiseStatus = "upcoming" | "dueToday" | "kept" | "keptLate" | "missed";

/**
 * A promise is kept when the customer's payments from the day it was made up to the promised
 * date reach the promised amount. After that date it is missed, until enough has been paid.
 */
export function promiseStatus(promise: PromiseLike_, payments: PaymentLike[], today: string) {
  const need = num(promise.amount) - 0.005;
  let byDate = 0;
  let byNow = 0;
  for (const p of payments) {
    if (p.customer_id !== promise.customer_id || p.paid_on < promise.made_on) continue;
    byNow += num(p.amount);
    if (p.paid_on <= promise.promised_on) byDate += num(p.amount);
  }
  const status: PromiseStatus =
    byDate >= need ? "kept" : today < promise.promised_on ? "upcoming" : today === promise.promised_on ? "dueToday" : byNow >= need ? "keptLate" : "missed";
  return { status, paid: round2(Math.min(num(promise.amount), status === "kept" ? byDate : byNow)) };
}

/** Each customer's most recent promise; an earlier one no longer counts once a new date was agreed. */
export function latestPromises<T extends PromiseLike_ & { created_at?: string }>(promises: T[]): T[] {
  const by = new Map<string, T>();
  const key = (p: T) => `${p.made_on}|${p.created_at ?? ""}|${p.id}`;
  for (const p of promises) {
    const old = by.get(p.customer_id);
    if (!old || key(p) > key(old)) by.set(p.customer_id, p);
  }
  return [...by.values()];
}

/** Promises that need the owner's attention: due today, and missed ones, oldest first. */
export function promisesToFollow<T extends PromiseLike_>(promises: T[], payments: PaymentLike[], today: string) {
  const rows = promises
    .map((p) => ({ promise: p, ...promiseStatus(p, payments, today) }))
    .sort((a, z) => (a.promise.promised_on + a.promise.id).localeCompare(z.promise.promised_on + z.promise.id));
  return { dueToday: rows.filter((r) => r.status === "dueToday"), missed: rows.filter((r) => r.status === "missed") };
}

/** Sunday in the shop's calendar week (Monday to Sunday). */
export const isSunday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0;

/**
 * The week ending on `today` (7 days): credit collected, who paid, and who is overdue —
 * a credit deadline that has passed, or debt that has been unpaid for 30 days or more.
 */
export function weeklyCreditSummary(
  customers: { id: string; name: string; archived?: boolean; credit_due_on?: string | null; balance_adjustment?: number | string | null; balance_adjusted_on?: string | null }[],
  sales: DebtSaleLike[],
  payments: DebtPaymentLike[],
  today: string,
  allocations: PaymentAllocationLike[] = [],
) {
  const from = isoAddDays(today, -6);
  const names = new Map(customers.map((c) => [c.id, c.name]));
  const paidBy = new Map<string, number>();
  for (const p of payments) {
    if (p.paid_on < from || p.paid_on > today) continue;
    paidBy.set(p.customer_id, round2((paidBy.get(p.customer_id) ?? 0) + num(p.amount)));
  }
  const payers = [...paidBy.entries()]
    .map(([id, amount]) => ({ id, name: names.get(id) ?? "", amount }))
    .sort((a, z) => z.amount - a.amount || a.id.localeCompare(z.id));
  const due = new Map(customers.map((c) => [c.id, c.credit_due_on ?? null]));
  const overdue = creditAgingReport(customers, sales, payments, today, allocations)
    .customers.filter((c) => c.worst !== "under30" || ((due.get(c.id) ?? today) < today))
    .map((c) => ({ id: c.id, name: c.name, balance: c.balance, oldest: c.oldest, days: daysBetween(c.oldest, today) }));
  return { from, to: today, collected: round2(payers.reduce((s, p) => s + p.amount, 0)), payers, overdue };
}

function isoAddDays(iso: string, days: number) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** Customers who still owe money, highest balance first; ties keep name order. */
export function highestBalances(
  customers: { id: string; name: string; archived?: boolean | null }[],
  balances: Record<string, { balance: number } | undefined>,
) {
  return customers
    .map((c) => ({ id: c.id, name: c.name, balance: balances[c.id]?.balance ?? 0 }))
    .filter((c) => c.balance > 0)
    .sort((a, z) => z.balance - a.balance || a.name.localeCompare(z.name));
}

/** Owner-only: what one customer's sales earned, in total and per item (most profitable first). */
export function customerProfit(lines: OwnerSalesLineLike[], customerId: string) {
  const totals = ownerSalesTotals(lines.filter((l) => l.customer_id === customerId));
  return {
    revenue: totals.revenue,
    cost: totals.cost,
    profit: totals.profit,
    items: [...totals.byItem].sort((a, z) => z.profit - a.profit || a.name.localeCompare(z.name)),
  };
}

export type AccountTxnLinks = { sale_id?: string | null; expense_id?: string | null; equb_entry_id?: string | null; debt_payment_id?: string | null; supplier_entry_id?: string | null; transfer_id?: string | null; loan_id?: string | null; loan_repayment_id?: string | null };
export type AccountTxnSource = "sale" | "expense" | "equb" | "payment" | "supplier" | "transfer" | "loan";
/** Where an account movement was recorded; null for a manual Money In / Money Out, the only kind that may be deleted directly. */
export function accountTxnSource(x: AccountTxnLinks): AccountTxnSource | null {
  if (x.transfer_id) return "transfer";
  if (x.loan_id || x.loan_repayment_id) return "loan";
  if (x.sale_id) return "sale";
  if (x.expense_id) return "expense";
  if (x.equb_entry_id) return "equb";
  if (x.debt_payment_id) return "payment";
  if (x.supplier_entry_id) return "supplier";
  return null;
}

/** Width of the small stock bar on a product card: full at three times the alert level (or any stock when no level is set). */
export function stockBarPct(stock: number | string, alertAt: number | string) {
  const s = Number(stock), a = Number(alertAt);
  if (!(s > 0)) return 0;
  if (!(a > 0)) return 100;
  return Math.max(4, Math.min(100, Math.round((s / (a * 3)) * 100)));
}

/** The period of the same length that ends the day before `from` (dates are yyyy-MM-dd). */
export function previousPeriod(from: string, to: string) {
  const day = 86_400_000;
  const a = Date.parse(`${from}T00:00:00Z`), b = Date.parse(`${to}T00:00:00Z`);
  const len = Math.max(0, Math.round((b - a) / day)) + 1;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(a - len * day), to: iso(a - day) };
}

/** Change from the previous period in percent (one decimal); null when there is nothing to compare with. */
export function periodChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return roundTo(((current - previous) / Math.abs(previous)) * 100, 1);
}

export type ProductTotals = { unit_price: number | string | null; stock: number | string | null; created_on: string | null; first_sold_on: string | null; last_sold_on: string | null; line_count: number; quantity: number | string; revenue: number | string; cost: number | string; loss: number | string };
/** A product is slow when its stock would last longer than this at the period's pace, or nothing sold in the last 30 days. */
export const SLOW_STOCK_DAYS = 60;
export const UNSOLD_DAYS = 30;

/**
 * One product's result for a period. Cost is the cost saved with each sale. `loss` is the total lost on the
 * sales made below cost, even when other sales keep the product in profit. Averages count only the days the
 * product existed inside the period, so a new product is not diluted by days before it was added.
 */
export function productProfit(p: ProductTotals, from: string, to: string, today: string) {
  const revenue = round2(num(p.revenue)), cost = round2(num(p.cost)), quantity = roundQuantity(num(p.quantity));
  const profit = round2(num(p.revenue) - num(p.cost));
  const started = [p.created_on, p.first_sold_on].filter((d): d is string => !!d).sort()[0] ?? from;
  const start = started > from ? started : from;
  const end = to < today ? to : today;
  const days = Math.max(1, daysBetween(start, end) + 1);
  const perDay = quantity / days, stock = num(p.stock ?? 0);
  const unsold = !p.last_sold_on || daysBetween(p.last_sold_on, today) >= UNSOLD_DAYS;
  const stockDays = perDay > 0 && stock > 0 ? Math.ceil(roundTo(stock / perDay, 3)) : null;
  const isNew = daysBetween(started, today) < UNSOLD_DAYS;
  return {
    revenue, cost, quantity, profit, days, stockDays, unsold,
    sold: p.line_count > 0,
    margin: revenue > 0 ? roundTo((profit / revenue) * 100, 1) : null,
    loss: round2(num(p.loss)),
    dailyRevenue: round2(revenue / days),
    dailyQuantity: roundQuantity(perDay),
    slow: stock > 0 && ((unsold && !isNew) || (stockDays != null && stockDays > SLOW_STOCK_DAYS)),
  };
}

export const PRODUCT_RANKS = ["most", "least", "loss", "unsold"] as const;
export type ProductRank = (typeof PRODUCT_RANKS)[number];
type Ranked = { name: string | null; result: { profit: number; loss: number; sold: boolean; unsold: boolean } };
/** Products by profit; those with no sale in the period stay listed, after the ones that sold. */
export function rankProducts<T extends Ranked>(rows: T[], rank: ProductRank): T[] {
  const list = rows.filter((r) => (rank === "loss" ? r.result.loss > 0 : rank === "unsold" ? r.result.unsold : true));
  const byName = (a: T, b: T) => (a.name ?? "").localeCompare(b.name ?? "");
  if (rank === "loss") return list.sort((a, b) => b.result.loss - a.result.loss || byName(a, b));
  const dir = rank === "least" ? 1 : -1;
  return list.sort((a, b) => Number(b.result.sold) - Number(a.result.sold) || dir * (a.result.profit - b.result.profit) || byName(a, b));
}

export type ProductDay = { sale_date: string; revenue: number | string };
/** Sales per day (per week or 30 days for long periods), each point beside the same point of the previous period. */
export function productTrend(rows: ProductDay[], from: string, to: string) {
  const prev = previousPeriod(from, to);
  const days = daysBetween(from, to) + 1;
  const size = days <= 31 ? 1 : days <= 183 ? 7 : 30;
  const count = Math.ceil(days / size);
  // Counted back from the last day, so only the oldest point can cover fewer days.
  const points = Array.from({ length: count }, (_, i) => {
    const offset = Math.min(days - 1, (count - i) * size - 1);
    return { date: new Date(Date.parse(`${to}T00:00:00Z`) - offset * 86400000).toISOString().slice(0, 10), current: 0, previous: 0 };
  });
  for (const r of rows) {
    const key = r.sale_date >= from && r.sale_date <= to ? "current" : r.sale_date >= prev.from && r.sale_date <= prev.to ? "previous" : null;
    if (!key) continue;
    const point = points[count - 1 - Math.floor(daysBetween(r.sale_date, key === "current" ? to : prev.to) / size)];
    if (point) point[key] = round2(point[key] + num(r.revenue));
  }
  return { size, points };
}

// ---------- End-of-day closing ----------

type CashEntry = { amount: number | string; method?: string | null; account_id?: string | null };
export type DayCashInput = {
  sales: SaleLike[];
  payments: CashEntry[];
  expenses: CashEntry[];
  supplierEntries: (CashEntry & { kind: string; equb_entry_id?: string | null })[];
  equbEntries: (CashEntry & { kind: string; supplier_id?: string | null })[];
  loans: CashEntry[];
  loanRepayments: CashEntry[];
  /** Movements of the cash accounts themselves; ones copied from another record are skipped. */
  accountTxns: (AccountTxnLinks & { account_id: string; direction: string; amount: number | string })[];
  accounts: { id: string; kind: string }[];
};
export type DayCashLine = { key: "sales" | "payments" | "loanRepayments" | "equbPayout" | "other" | "expenses" | "suppliers" | "equbContribution" | "loans"; amount: number };

/** Cash that entered and left the drawer in one day. Entries paid from a bank, Telebirr or card account never count. */
export function dayCash(input: DayCashInput) {
  const cashAccounts = new Set(input.accounts.filter((a) => a.kind === "cash").map((a) => a.id));
  const inDrawer = (x: CashEntry) => (x.method == null || x.method === "cash") && (!x.account_id || cashAccounts.has(x.account_id));
  const sum = (xs: CashEntry[]) => round2(xs.filter(inDrawer).reduce((s, x) => s + num(x.amount), 0));
  // A transfer moves cash into or out of the drawer and has no other record in this list.
  const standalone = input.accountTxns.filter((x) => cashAccounts.has(x.account_id) && [null, "transfer"].includes(accountTxnSource(x)));
  // An Equb payout sent straight to a supplier never passes through the drawer, on either side.
  const inLines: DayCashLine[] = [
    { key: "sales", amount: summarize(input.sales, [], []).byMethod.cash },
    { key: "payments", amount: sum(input.payments) },
    { key: "loanRepayments", amount: sum(input.loanRepayments) },
    { key: "equbPayout", amount: sum(input.equbEntries.filter((e) => e.kind === "payout" && !e.supplier_id)) },
    { key: "other", amount: sum(standalone.filter((x) => x.direction === "in")) },
  ];
  const outLines: DayCashLine[] = [
    { key: "expenses", amount: sum(input.expenses) },
    { key: "suppliers", amount: sum(input.supplierEntries.filter((e) => e.kind === "payment" && !e.equb_entry_id)) },
    { key: "equbContribution", amount: sum(input.equbEntries.filter((e) => e.kind === "contribution")) },
    { key: "loans", amount: sum(input.loans) },
    { key: "other", amount: sum(standalone.filter((x) => x.direction !== "in")) },
  ];
  const total = (lines: DayCashLine[]) => round2(lines.reduce((s, l) => s + l.amount, 0));
  return { inLines, outLines, cashIn: total(inLines), cashOut: total(outLines) };
}

/** Expected drawer cash, the shortage (negative) or surplus, and what stays for the next day. */
export function closingResult(opening: number, cashIn: number, cashOut: number, counted: number, takenOut: number) {
  const expected = round2(opening + cashIn - cashOut);
  return { expected, difference: round2(counted - expected), left: round2(counted - takenOut) };
}

/** The newest closing before a day that was not reopened: its remaining cash starts the day. */
export function previousClosing<T extends { closing_date: string; reopened_at: string | null }>(closings: T[], date: string): T | null {
  return closings.filter((c) => !c.reopened_at && c.closing_date < date).sort((a, b) => b.closing_date.localeCompare(a.closing_date))[0] ?? null;
}

// ---------- New sale page ----------

/** What one tap or one press of plus adds: 100 for goods priced per gram, otherwise 1. */
export const saleStep = (unit: string) => (unit === "g" ? 100 : 1);

/** Quantity after plus or minus. Minus never reaches zero: removing an item is its own button. */
export function stepSaleQuantity(quantity: number | string, unit: string, direction: 1 | -1) {
  const now = num(quantity);
  const next = round3(now + direction * saleStep(unit));
  return next > 0 ? next : now;
}

/** Change to give back, or what is still missing from the cash handed over. */
export function cashChange(total: number, received: number) {
  const diff = round2(received - total);
  return { change: Math.max(0, diff), missing: Math.max(0, -diff) };
}

// ---------- Expenses page: rent, tax and other fixed costs ----------

export type FixedCostRule = { kind: string; name: string; category: string; amount: number | string; frequency: string; every_n: number; next_on: string; end_on: string | null; enabled: boolean; authorized: boolean; last_status: string };
export type FixedCost = {
  category: string; name: string; amount: number; frequency: string;
  paid: number; paidTimes: number; lastPaid: string | null;
  /** Dates that have come but are not recorded yet. */
  due: { since: string; times: number; amount: number } | null;
  next: string | null;
  /** Nothing records this cost any more: the last day it ran, or null when it was switched off or never approved. */
  stopped: { on: string | null } | null;
};

/** For each fixed cost: what was recorded in the given expenses, what is due by today, and whether its schedule still runs. */
export function fixedCosts(rules: FixedCostRule[], expenses: ExpenseLike[], today: string): FixedCost[] {
  const mine = rules.filter((r) => r.kind === "expense");
  const running = (r: FixedCostRule) => r.enabled && r.authorized && r.last_status !== "finished" && (!r.end_on || r.next_on <= r.end_on);
  return [...new Set(mine.map((r) => r.category))].map((category) => {
    const all = mine.filter((r) => r.category === category);
    const active = all.filter(running);
    const paid = expenses.filter((e) => e.category === category && e.expense_date <= today);
    const dues = active.flatMap((r) => {
      const until = r.end_on && r.end_on < today ? r.end_on : today;
      const at = (k: number) => (r.frequency === "monthly" || r.frequency === "yearly" ? installmentDate(r.next_on, "monthly", k * r.every_n * (r.frequency === "yearly" ? 12 : 1)) : isoAddDays(r.next_on, k * r.every_n * (r.frequency === "weekly" ? 7 : 1)));
      let times = 0;
      while (times < 400 && at(times) <= until) times++;
      return times ? [{ since: r.next_on, times, amount: times * num(r.amount) }] : [];
    });
    const since = dues.map((d) => d.since).sort()[0];
    const due = since ? { since, times: dues.reduce((s, d) => s + d.times, 0), amount: round2(dues.reduce((s, d) => s + d.amount, 0)) } : null;
    const shown = active[0] ?? all[0]!;
    return {
      category, name: shown.name, amount: num(shown.amount), frequency: shown.frequency,
      paid: round2(paid.reduce((s, e) => s + num(e.amount), 0)), paidTimes: paid.length, lastPaid: paid.map((e) => e.expense_date).sort().pop() ?? null,
      due, next: active.map((r) => r.next_on).filter((d) => d > today).sort()[0] ?? null,
      stopped: active.length ? null : { on: all.map((r) => r.end_on).filter((d): d is string => !!d && d < today).sort().pop() ?? null },
    };
  });
}

export const EXPENSE_COVERS = ["daily", "weekly", "monthly", "yearly"] as const;
export type ExpenseCovers = (typeof EXPENSE_COVERS)[number];
/** How many days one payment covers, counted from its date to the same day of the next period. */
export function coveredDays(date: string, covers: ExpenseCovers) {
  if (covers === "daily") return 1;
  return covers === "weekly" ? 7 : daysBetween(date, installmentDate(date, "monthly", covers === "yearly" ? 12 : 1));
}

/**
 * The part of each expense that belongs to the days from `from` to `to`. A monthly rent counts a little
 * every day; the shares of all its days always add up to exactly what was paid.
 */
export function spreadExpenses<T extends ExpenseLike & { spread_days?: number | null }>(expenses: T[], from: string, to: string): (Omit<T, "amount"> & { amount: number })[] {
  return expenses.flatMap((e) => {
    const n = Math.max(1, e.spread_days ?? 1);
    const first = Math.max(0, daysBetween(e.expense_date, from));
    const last = Math.min(n - 1, daysBetween(e.expense_date, to));
    if (last < first) return [];
    const upTo = (day: number) => round2((num(e.amount) * day) / n);
    return [{ ...e, amount: round2(upTo(last + 1) - upTo(first)) }];
  });
}
