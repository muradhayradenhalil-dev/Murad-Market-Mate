import { searchCustomers } from "./customer-search";
import {
  agingBucket, creditAgingReport, creditLimitLevel, customerBalances, installmentPlan, latestPromises, promiseStatus, reliabilityByCustomer, roundTo,
  type DebtPaymentLike, type DebtSaleLike, type PaymentAllocationLike, type PromiseLike_, type Reliability,
} from "./finance";
import { addDays } from "./format";

export const COLLECT_FILTERS = ["all", "overdue", "week", "near", "over30"] as const;
export type CollectFilter = (typeof COLLECT_FILTERS)[number];
export type CreditSearch = { filter?: CollectFilter; q?: string };

/** The Credit list as it was last shown, so the customer card can lead back to the same place. */
export const lastCreditView: { search: CreditSearch } = { search: {} };

type CustomerLike = {
  id: string; name: string; phone?: string | null; archived: boolean; credit_limit: number | null; credit_due_on?: string | null;
  balance_adjustment?: number | string | null; balance_adjusted_on?: string | null; reliability_override?: string | null;
  installment_amount?: number | string | null; installment_frequency?: string | null; installment_start?: string | null;
};
export type OpenPromise = { on: string; amount: number; status: "upcoming" | "dueToday" | "missed" };
export type CollectionRow<C> = {
  customer: C;
  balance: number;
  overdue: boolean;
  /** Days past the date the money was due; 0 on day 30 itself. */
  overdueDays: number;
  /** The next date money is expected: a promise, an agreed date, or day 30. */
  dueOn: string | null;
  /** Age of the oldest unpaid item, null when nothing is owed. */
  ageDays: number | null;
  over30: boolean;
  promise: OpenPromise | null;
  /** A promised date is still ahead: no reminders until then. */
  paused: boolean;
  reliability: Reliability;
  tag: Reliability["tag"];
};

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Who owes what, since when, and what was agreed. Overdue means unpaid for 30 days or more, past the
 * customer's agreed date or installment, or past a promise that was not kept.
 */
export function collectionRows<C extends CustomerLike>(
  customers: C[], sales: DebtSaleLike[], payments: DebtPaymentLike[], allocations: PaymentAllocationLike[],
  promises: (PromiseLike_ & { created_at?: string })[], today: string,
): CollectionRow<C>[] {
  const balances = customerBalances(customers.map((c) => c.id), sales, payments, customers);
  const aging = new Map(creditAgingReport(customers, sales, payments, today, allocations).customers.map((a) => [a.id, a]));
  const reliability = reliabilityByCustomer(customers, sales, payments, today);
  const promised = new Map(latestPromises(promises).map((p) => [p.customer_id, p]));
  const paysBy = new Map<string, DebtPaymentLike[]>();
  for (const p of payments) paysBy.set(p.customer_id, [...(paysBy.get(p.customer_id) ?? []), p]);
  return customers.map((c) => {
    const balance = balances[c.id]?.balance ?? 0;
    const pays = paysBy.get(c.id) ?? [];
    const age = aging.get(c.id);
    const owes = balance > 0 && !c.archived;
    const over30 = owes && !!age && agingBucket(age.oldest, today) !== "under30";
    const agreed = owes ? (c.credit_due_on ?? installmentPlan(balance, c, pays, today, 1)?.rows[0]?.due ?? null) : null;
    const p = owes ? promised.get(c.id) : undefined;
    const status = p ? promiseStatus(p, pays, today).status : null;
    const promise: OpenPromise | null = p && (status === "upcoming" || status === "dueToday" || status === "missed") ? { on: p.promised_on, amount: Number(p.amount), status } : null;
    const late = [
      ...(over30 && age ? [age.days - 30] : []),
      ...(agreed && agreed < today ? [days(agreed, today)] : []),
      ...(promise?.status === "missed" ? [days(promise.on, today)] : []),
    ];
    const ahead = [...(agreed && agreed >= today ? [agreed] : []), ...(owes && age && !over30 ? [addDays(age.oldest, 30)] : [])].sort();
    const r = reliability[c.id]!;
    return {
      customer: c, balance, overdue: late.length > 0, overdueDays: Math.max(0, ...late),
      dueOn: promise && promise.status !== "missed" ? promise.on : (ahead[0] ?? null),
      ageDays: owes && age ? age.days : null, over30, promise, paused: promise?.status === "upcoming", reliability: r, tag: r.tag,
    };
  });
}

type Filterable = { customer: { id: string; name: string; phone?: string | null; archived: boolean; credit_limit: number | null }; balance: number; overdue: boolean; over30: boolean; dueOn: string | null };

/** "This week" is today and the six days after it. */
export function matchesFilter(r: Filterable, filter: CollectFilter, today: string) {
  if (filter === "overdue") return r.overdue;
  if (filter === "week") return r.dueOn !== null && r.dueOn >= today && r.dueOn <= addDays(today, 6);
  if (filter === "near") return ["near", "reached", "over"].includes(creditLimitLevel(r.balance, r.customer.credit_limit));
  if (filter === "over30") return r.over30;
  return true;
}

/** The list to collect from: overdue customers first, then the largest amount owed. */
export function collectionList<T extends Filterable>(rows: T[], filter: CollectFilter, search: string, today: string, archived = false): T[] {
  let list = rows.filter((r) => r.customer.archived === archived && (archived || matchesFilter(r, filter, today)));
  if (search.trim()) {
    const hits = new Set(searchCustomers(list.map((r) => r.customer), search).map((c) => c.id));
    list = list.filter((r) => hits.has(r.customer.id));
  }
  return list.sort((a, z) => Number(z.overdue) - Number(a.overdue) || z.balance - a.balance || a.customer.name.localeCompare(z.customer.name));
}

/** Total owed and the overdue part of it; archived customers and overpaid accounts do not count. */
export function collectionTotals(rows: { customer: { archived: boolean }; balance: number; overdue: boolean }[]) {
  const owing = rows.filter((r) => !r.customer.archived && r.balance > 0);
  const late = owing.filter((r) => r.overdue);
  const sum = (l: typeof owing) => roundTo(l.reduce((s, r) => s + r.balance, 0), 2);
  return { owed: sum(owing), owing: owing.length, overdue: sum(late), overdueCount: late.length };
}
