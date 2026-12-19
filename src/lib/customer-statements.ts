import { installmentPlan, itemsRevenue, type DebtSaleLike, type CustomerBalance } from "./finance";
import { addDays } from "./format";

/** Customer-facing statement data intentionally has no purchase costs or profit fields. */
export function customerStatement(sales: DebtSaleLike[]) {
  const items = [...sales]
    .sort((a, b) => (a.sale_date + a.id).localeCompare(b.sale_date + b.id))
    .flatMap((s) =>
      s.sale_items.map((i) => ({
        date: s.sale_date,
        name: i.item_name_am || i.item_name,
        quantity: Number(i.quantity_precise ?? i.quantity),
        price: Number(i.unit_price),
        total:
          i.line_total_birr == null
            ? Math.round(Number(i.quantity_precise ?? i.quantity) * Number(i.unit_price) * 100) /
              100
            : Number(i.line_total_birr),
      })),
    );
  return { items, total: itemsRevenue(sales.flatMap((s) => s.sale_items)) };
}

export type CreditReminder = {
  id: string;
  name: string;
  amount: number;
  due: string;
  status: "overdue" | "due";
  kind: "deadline" | "installment";
};

/**
 * Customers to remind: a credit deadline, or else a repayment-plan installment, due within
 * 3 days or overdue. A customer whose balance is zero (or who is archived) is never reminded.
 */
export function creditDeadlineReminders(
  customers: {
    id: string;
    name: string;
    credit_due_on?: string | null;
    archived?: boolean;
    installment_amount?: number | string | null;
    installment_frequency?: string | null;
    installment_start?: string | null;
  }[],
  balances: Record<string, CustomerBalance>,
  today: string,
  payments: { customer_id: string; amount: number | string; paid_on: string }[] = [],
): CreditReminder[] {
  const until = addDays(today, 3);
  return customers
    .flatMap((c): CreditReminder[] => {
      const balance = balances[c.id]?.balance ?? 0;
      if (c.archived || balance <= 0) return [];
      if (c.credit_due_on && c.credit_due_on <= until) {
        return [
          {
            id: c.id,
            name: c.name,
            amount: balance,
            due: c.credit_due_on,
            status: c.credit_due_on < today ? "overdue" : "due",
            kind: "deadline",
          },
        ];
      }
      const rows =
        installmentPlan(
          balance,
          c,
          payments.filter((p) => p.customer_id === c.id),
          today,
        )?.rows.filter((r) => r.due <= until) ?? [];
      const first = rows[0];
      if (!first) return [];
      const amount = Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;
      return [
        {
          id: c.id,
          name: c.name,
          amount,
          due: first.due,
          status: first.due < today ? "overdue" : "due",
          kind: "installment",
        },
      ];
    })
    .sort((a, b) => (a.due + a.id).localeCompare(b.due + b.id));
}

/** Customer exports require an actual Amharic name, not an invented translation. */
export function isAmharicItemName(name: string) {
  return /[\u1200-\u137f]/.test(name) && !/[A-Za-z]/.test(name);
}
