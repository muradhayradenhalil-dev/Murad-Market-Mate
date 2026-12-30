import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { creditDeadlineReminders } from "@/lib/customer-statements";
import { creditAgingReport, customerBalances, overdueCredit, reliabilityByCustomer } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { allocationsQuery, creditSalesQuery, customersQuery, paymentsQuery } from "@/lib/shop-data";

/** Every customer's balance, overdue state (same rule as the Dashboard) and reliability tag. */
export function useCreditOverview() {
  const customers = useQuery(customersQuery());
  const sales = useQuery(creditSalesQuery());
  const payments = useQuery(paymentsQuery());
  const allocations = useQuery(allocationsQuery());
  const loading = customers.isPending || sales.isPending || payments.isPending || allocations.isPending;
  const error = customers.error ?? sales.error ?? payments.error ?? allocations.error;
  const day = todayISO();
  const rows = useMemo(() => {
    // Partly loaded records would show wrong balances for a moment.
    if (!customers.data || !sales.data || !payments.data || !allocations.data) return [];
    const list = customers.data;
    const balances = customerBalances(list.map((c) => c.id), sales.data, payments.data, list);
    const report = creditAgingReport(list, sales.data, payments.data, day, allocations.data);
    const pastDue = creditDeadlineReminders(list, balances, day, payments.data).filter((r) => r.status === "overdue").map((r) => r.id);
    const overdue = new Set(overdueCredit(report, pastDue).customers.map((c) => c.id));
    const tags = reliabilityByCustomer(list, sales.data, payments.data, day);
    return list.map((c) => ({ customer: c, balance: balances[c.id]?.balance ?? 0, overdue: overdue.has(c.id), tag: tags[c.id]?.tag ?? ("regular" as const) }));
  }, [customers.data, sales.data, payments.data, allocations.data, day]);
  return { rows, loading, error };
}
