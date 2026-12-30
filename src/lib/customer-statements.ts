import { lineTotal } from "./finance";
import {
  installmentPlan,
  itemsRevenue,
  type DebtSaleLike,
  type CustomerBalance,
  type LedgerRow,
} from "./finance";
import { accountName } from "./account-brand";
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
            ? lineTotal(i.quantity_precise ?? i.quantity, i.unit_price)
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

export type StatementDoc = {
  shopName: string;
  date: string;
  customerName: string;
  phone: string | null;
  items: { date: string | null; name: string; quantity: number; price: number; total: number }[];
  payments: { date: string | null; method: string | null; amount: number }[];
  correction: number;
  purchases: number;
  paid: number;
  balance: number;
  paymentDetails: string[];
};

export type StatementAccount = { kind: string; nickname: string | null; number: string };

/** "ባንክ፦ ንግድ ባንክ · 1000…": one line per account, exactly as customers read it. */
export function statementAccountLines(accounts: StatementAccount[]) {
  return accounts.map((a) => {
    const kind = a.kind === "telebirr" ? "ቴሌብር" : "ባንክ";
    const nick = accountName(a, "am");
    return `${kind}፦ ${nick && nick !== kind ? `${nick} · ` : ""}${a.number.trim()}`;
  });
}

/**
 * Everything a customer's PDF statement may contain. Built field by field from the ledger,
 * which carries selling prices only, so no cost or profit can reach the document.
 */
export function customerStatementDoc(input: {
  shopName: string;
  date: string;
  customerName: string;
  phone?: string | null;
  ledger: { rows: LedgerRow[]; purchases: number; paid: number; balance: number };
  accounts?: StatementAccount[];
}): StatementDoc {
  const items = input.ledger.rows
    .filter((r) => r.kind === "item")
    .map((r) => ({
      date: r.date,
      name: r.name,
      quantity: r.quantity,
      price: r.unitPrice,
      total: r.amount,
    }));
  if (items.some((i) => !isAmharicItemName(i.name))) throw new Error("amharic_name_required");
  return {
    shopName: input.shopName,
    date: input.date,
    customerName: input.customerName,
    phone: input.phone ?? null,
    items,
    payments: input.ledger.rows
      .filter((r) => r.kind === "payment")
      .map((r) => ({ date: r.date, method: r.method, amount: -r.amount })),
    correction: input.ledger.rows
      .filter((r) => r.kind === "correction")
      .reduce((s, r) => s + r.amount, 0),
    purchases: input.ledger.purchases,
    paid: input.ledger.paid,
    balance: input.ledger.balance,
    paymentDetails: statementAccountLines(input.accounts ?? []),
  };
}
