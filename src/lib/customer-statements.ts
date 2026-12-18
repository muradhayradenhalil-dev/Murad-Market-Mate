import { itemsRevenue, type DebtSaleLike, type PaymentLike, type CustomerBalance } from "./finance";
import { addDays } from "./format";

/** Customer-facing statement data intentionally has no purchase costs or profit fields. */
export function customerStatement(sales: DebtSaleLike[]) {
  const items = [...sales].sort((a, b) => (a.sale_date + a.id).localeCompare(b.sale_date + b.id)).flatMap((s) => s.sale_items.map((i) => ({
    date: s.sale_date, name: i.item_name, quantity: Number(i.quantity_precise ?? i.quantity), price: Number(i.unit_price),
    total: i.line_total_birr == null ? Math.round(Number(i.quantity_precise ?? i.quantity) * Number(i.unit_price) * 100) / 100 : Number(i.line_total_birr),
  })));
  return { items, total: itemsRevenue(sales.flatMap((s) => s.sale_items)) };
}

export function creditDeadlineReminders(
  customers: { id: string; name: string; credit_due_on?: string | null; archived?: boolean }[],
  balances: Record<string, CustomerBalance>, today: string,
) {
  return customers.flatMap((c) => {
    const balance = balances[c.id]?.balance ?? 0;
    if (c.archived || !c.credit_due_on || balance <= 0 || c.credit_due_on > addDays(today, 3)) return [];
    return [{ id: c.id, name: c.name, amount: balance, due: c.credit_due_on, status: c.credit_due_on < today ? "overdue" as const : "due" as const }];
  }).sort((a, b) => (a.due + a.id).localeCompare(b.due + b.id));
}
