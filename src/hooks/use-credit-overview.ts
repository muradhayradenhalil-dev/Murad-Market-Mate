import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { collectionRows } from "@/lib/credit-collection";
import { todayISO } from "@/lib/format";
import { allocationsQuery, creditSalesQuery, customersQuery, paymentsQuery, promisesQuery } from "@/lib/shop-data";

/** Every customer's balance, overdue state, promise and reliability: one source for the Credit page, the Dashboard counts and Settings. */
export function useCreditOverview(enabled = true) {
  const customers = useQuery({ ...customersQuery(), enabled });
  const sales = useQuery({ ...creditSalesQuery(), enabled });
  const payments = useQuery({ ...paymentsQuery(), enabled });
  const allocations = useQuery({ ...allocationsQuery(), enabled });
  const promises = useQuery({ ...promisesQuery(), enabled });
  const all = [customers, sales, payments, allocations, promises];
  const loading = enabled && all.some((q) => q.isPending);
  const error = all.find((q) => q.error)?.error ?? null;
  const day = todayISO();
  const rows = useMemo(
    // Partly loaded records would show wrong balances for a moment.
    () => (enabled && customers.data && sales.data && payments.data && allocations.data && promises.data ? collectionRows(customers.data, sales.data, payments.data, allocations.data, promises.data, day) : []),
    [enabled, customers.data, sales.data, payments.data, allocations.data, promises.data, day],
  );
  return { rows, loading, error };
}
