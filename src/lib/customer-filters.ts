import { searchCustomers } from "./customer-search";
import { creditLimitLevel } from "./finance";

export const CUSTOMER_FILTERS = ["all", "overdue", "near", "highest", "archived"] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
type Row = { customer: { id: string; name: string; phone?: string | null; credit_limit: number | null; archived: boolean }; balance: number; overdue: boolean };

/** The Settings customer list: archived customers only under their own filter; "near" includes customers at or over their limit. */
export function filterCustomers<T extends Row>(rows: T[], filter: CustomerFilter, search: string): T[] {
  let list = rows.filter((r) => r.customer.archived === (filter === "archived"));
  if (filter === "overdue") list = list.filter((r) => r.overdue);
  if (filter === "near") list = list.filter((r) => ["near", "reached", "over"].includes(creditLimitLevel(r.balance, r.customer.credit_limit)));
  if (filter === "highest") list = list.filter((r) => r.balance > 0);
  list = filter === "all" || filter === "archived" ? [...list].sort((a, b) => a.customer.name.localeCompare(b.customer.name)) : [...list].sort((a, b) => b.balance - a.balance || a.customer.name.localeCompare(b.customer.name));
  if (!search.trim()) return list;
  const hits = new Set(searchCustomers(list.map((r) => r.customer), search).map((c) => c.id));
  return list.filter((r) => hits.has(r.customer.id));
}
