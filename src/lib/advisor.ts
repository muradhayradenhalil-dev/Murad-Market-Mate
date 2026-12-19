import {
  creditAgingReport, priceSuggestions, profitAndLoss, revenueForecast, stockStatus,
  type DatedItem, type DebtPaymentLike, type DebtSaleLike, type ExpenseLike, type ItemLike, type PricedProduct, type SaleLike,
} from "./finance";
import { addDays } from "./format";

export type AdvisorSaleItem = ItemLike & { product_id: string | null; item_name: string };
export type AdvisorSale = Omit<SaleLike, "sale_items"> & { sale_items: AdvisorSaleItem[] };
export type AdvisorProduct = PricedProduct & { unit: string };
export type AdvisorInput = {
  /** Sales and expenses from the last 60 days (today included). */
  sales: AdvisorSale[];
  expenses: ExpenseLike[];
  products: AdvisorProduct[];
  customers: Parameters<typeof creditAgingReport>[0];
  creditSales: DebtSaleLike[];
  payments: DebtPaymentLike[];
  /** Payments applied to chosen items, so debt age matches the dashboard. */
  allocations?: Parameters<typeof creditAgingReport>[4];
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (now: number, before: number) => (before > 0 ? round2(((now - before) / before) * 100) : null);
const qty = (i: ItemLike) => Number(i.quantity_precise ?? i.quantity) || 0;
const revenue = (i: ItemLike) => (i.line_total_birr == null ? qty(i) * (Number(i.unit_price) || 0) : Number(i.line_total_birr) || 0);

/**
 * The figures the AI advisor may talk about. Everything is computed here from shop records
 * with the same formulas as Reports, so the model explains numbers and never produces them.
 */
export function buildAdvisorSnapshot(input: AdvisorInput, today: string) {
  const from = addDays(today, -29);
  const priorFrom = addDays(today, -59);
  const inLast = (d: string) => d >= from && d <= today;
  const inPrior = (d: string) => d >= priorFrom && d < from;
  const now = profitAndLoss(input.sales.filter((s) => inLast(s.sale_date)), input.expenses.filter((e) => inLast(e.expense_date)));
  const before = profitAndLoss(input.sales.filter((s) => inPrior(s.sale_date)), input.expenses.filter((e) => inPrior(e.expense_date)));

  const items: DatedItem[] = input.sales.flatMap((s) => s.sale_items.map((i) => ({ ...i, date: s.sale_date })));
  const forecast = revenueForecast(items, today);

  const sold = new Map<string, { name: string; quantity: number; revenue: number; profit: number }>();
  for (const s of input.sales) {
    if (!inLast(s.sale_date)) continue;
    for (const i of s.sale_items) {
      const key = i.product_id ?? `name:${i.item_name}`;
      const row = sold.get(key) ?? { name: i.item_name, quantity: 0, revenue: 0, profit: 0 };
      const r = revenue(i);
      row.quantity = round2(row.quantity + qty(i));
      row.revenue = round2(row.revenue + r);
      row.profit = round2(row.profit + r - qty(i) * (Number(i.unit_cost) || 0));
      sold.set(key, row);
    }
  }
  const topProducts = [...sold.values()].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)).slice(0, 8);

  const short = input.products
    .map((p) => ({ name: p.name, stock: Number(p.stock) || 0, unit: p.unit, status: stockStatus(p.stock, p.low_stock_alert) }))
    .filter((p) => p.status !== "ok")
    .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "out" ? -1 : 1));
  const unsold = input.products.filter((p) => Number(p.stock) > 0 && !sold.has(p.id));

  const aging = creditAgingReport(input.customers, input.creditSales, input.payments, today, input.allocations ?? []);

  return {
    today,
    currency: "ETB (Birr)",
    last_30_days: {
      revenue: now.revenue, cost_of_items: now.cost, gross_profit: now.grossProfit, expenses: now.expenses,
      net_profit: now.netProfit, net_margin_pct: now.margin, sales_count: now.salesCount,
      expenses_by_category: Object.fromEntries(now.byCategory),
    },
    previous_30_days: { revenue: before.revenue, net_profit: before.netProfit, sales_count: before.salesCount },
    change_pct: { revenue: pct(now.revenue, before.revenue), net_profit: before.netProfit > 0 ? pct(now.netProfit, before.netProfit) : null },
    forecast_next_30_days: { revenue: forecast.revenue, gross_profit: forecast.profit, sales_trend_pct: forecast.trendPct },
    top_products_last_30_days: topProducts,
    stock: {
      products: input.products.length,
      value_at_cost: round2(input.products.reduce((t, p) => t + Math.max(0, Number(p.stock) || 0) * (Number(p.unit_cost) || 0), 0)),
      out_of_stock: short.filter((p) => p.status === "out").length,
      running_low: short.filter((p) => p.status === "low").length,
      to_restock: short.slice(0, 10),
      in_stock_but_unsold_30_days: unsold.length,
      unsold_examples: unsold.slice(0, 8).map((p) => p.name),
    },
    price_suggestions: priceSuggestions(input.products, items, today).slice(0, 8).map((s) => ({ name: s.name, current: s.current, suggested: s.suggested, reason: s.reason })),
    customer_credit: {
      total_owed: aging.total,
      customers_owing: aging.customers.length,
      by_age_days: { "under 30": aging.totals.under30, "30-60": aging.totals.d30_60, "over 60": aging.totals.over60 },
      largest: [...aging.customers].sort((a, b) => b.balance - a.balance || a.id.localeCompare(b.id)).slice(0, 5).map((c) => ({ name: c.name, balance: c.balance, oldest_unpaid_since: c.oldest })),
    },
  };
}
export type AdvisorSnapshot = ReturnType<typeof buildAdvisorSnapshot>;

export type AdvisorTurn = { role: "user" | "assistant"; text: string };

export const ADVISOR_RULES = `You are the business advisor for a small shop in Ethiopia. You give guidance only; you cannot record, change or delete anything.
Use only the figures in SHOP FIGURES. Never invent, estimate or recalculate numbers; quote them as given, in Birr. If a figure is missing, say the app has no record of it.
Give practical, specific advice a shopkeeper can act on today: what to restock, which debts to collect first, which costs or prices to look at. Name the products and customers from the figures.
Price suggestions are suggestions only; the owner decides.
Be brief: at most 6 short lines. Plain text only, no markdown symbols; start list lines with "• ".`;

export function advisorInstructions(snapshot: AdvisorSnapshot, lang: "en" | "am") {
  return `${ADVISOR_RULES}
Answer in the language of the owner's question (Amharic in Ethiopic script, or English). If unclear, answer in ${lang === "am" ? "Amharic" : "English"}.

SHOP FIGURES (JSON):
${JSON.stringify(snapshot)}`;
}
