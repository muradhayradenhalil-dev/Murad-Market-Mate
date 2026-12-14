import { itemsRevenue, itemsCost } from "./finance";

type Item = { quantity: number | string; unit_price: number | string; unit_cost: number | string };
export type SummarySale = { payment_method: string; sale_items: Item[] };
export type SummaryMovement = { product_id: string; kind: string; quantity: number | string };
export type SummaryPayment = { amount: number | string; method: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Br`;

/** Totals for one shop day: sales by method, stock in/out per product, customer payments. */
export function dailySummary(sales: SummarySale[], movements: SummaryMovement[], payments: SummaryPayment[]) {
  const byMethod: Record<string, number> = {};
  for (const s of sales) byMethod[s.payment_method] = r2((byMethod[s.payment_method] ?? 0) + itemsRevenue(s.sale_items));
  const items = sales.flatMap((s) => s.sale_items);
  const revenue = r2(itemsRevenue(items));
  const stock: Record<string, { in: number; out: number }> = {};
  for (const m of movements) {
    const q = Number(m.quantity) || 0;
    const row = (stock[m.product_id] ??= { in: 0, out: 0 });
    if (q >= 0) row.in = r2(row.in + q); else row.out = r2(row.out - q);
  }
  const paid: Record<string, number> = {};
  for (const p of payments) paid[p.method] = r2((paid[p.method] ?? 0) + Number(p.amount));
  return { count: sales.length, revenue, profit: r2(revenue - itemsCost(items)), byMethod, stock, paymentsTotal: r2(payments.reduce((a, p) => a + Number(p.amount), 0)), paymentsCount: payments.length, paid };
}

export function summaryText(day: string, s: ReturnType<typeof dailySummary>, names: Record<string, string>) {
  const lines = [`Murad Shop — daily summary for ${day}`, "", `SALES: ${s.count} sales, ${money(s.revenue)} (gross profit ${money(s.profit)})`];
  for (const [m, v] of Object.entries(s.byMethod)) lines.push(`  ${m}: ${money(v)}`);
  lines.push("", "STOCK CHANGES:");
  const st = Object.entries(s.stock);
  if (!st.length) lines.push("  none");
  for (const [id, v] of st.slice(0, 40)) lines.push(`  ${names[id] ?? "Product"}: +${v.in} in, −${v.out} out`);
  if (st.length > 40) lines.push(`  …and ${st.length - 40} more products`);
  lines.push("", `CUSTOMER PAYMENTS: ${s.paymentsCount}, ${money(s.paymentsTotal)}`);
  for (const [m, v] of Object.entries(s.paid)) lines.push(`  ${m}: ${money(v)}`);
  return lines.join("\n");
}
