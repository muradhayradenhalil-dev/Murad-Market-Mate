import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { searchCustomers } from "@/lib/customer-search";
import { customerBalances, customerDebtItems, type ReceiveMethod } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { allocationsQuery, creditSalesQuery, customersQuery, paymentsQuery, type Customer } from "@/lib/shop-data";
import { Money } from "./Money";
import { PaymentDialog, type PaymentPrefill } from "./PaymentDialog";

/** Dashboard shortcut: pick a customer who owes money, then record the payment in the usual payment form. */
export function ReceivePaymentDialog({ open, onOpenChange, prefill, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; prefill?: PaymentPrefill | undefined; onSaved?: ((id: string, saved: { amount: number; method: ReceiveMethod }) => void) | undefined }) {
  const { t } = useI18n();
  const customers = useQuery({ ...customersQuery(), enabled: open });
  const sales = useQuery({ ...creditSalesQuery(), enabled: open });
  const payments = useQuery({ ...paymentsQuery(), enabled: open });
  const allocations = useQuery({ ...allocationsQuery(), enabled: open });
  const [search, setSearch] = useState("");
  const [paying, setPaying] = useState<{ customer: Customer; balance: number } | null>(null);
  const loading = customers.isLoading || sales.isLoading || payments.isLoading;

  const owing = useMemo(() => {
    if (loading) return [];
    const list = (customers.data ?? []).filter((c) => !c.archived);
    const b = customerBalances(list.map((c) => c.id), sales.data ?? [], payments.data ?? [], list);
    return list
      .map((c) => ({ customer: c, balance: b[c.id]?.balance ?? 0 }))
      .filter((r) => r.balance > 0)
      .sort((a, z) => z.balance - a.balance);
  }, [customers.data, sales.data, payments.data, loading]);

  const shown = useMemo(() => {
    if (!search.trim()) return owing.slice(0, 30);
    const hits = new Set(searchCustomers(owing.map((r) => r.customer), search).map((c) => c.id));
    return owing.filter((r) => hits.has(r.customer.id)).slice(0, 30);
  }, [owing, search]);

  return (
    <>
      <Dialog open={open && !paying} onOpenChange={(o) => { if (!o) { setSearch(""); onOpenChange(false); } }}>
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">{t("receivePayment")}</DialogTitle>
            <DialogDescription>{t("payingCustomer")}</DialogDescription>
          </DialogHeader>
          <Input type="search" aria-label={t("searchCustomers")} placeholder={t("searchCustomers")} value={search} onChange={(e) => setSearch(e.target.value)} />
          {loading ? (
            <p className="text-muted-foreground">{t("loading")}</p>
          ) : shown.length === 0 ? (
            <p className="text-muted-foreground">{owing.length ? t("noMatchingCustomers") : t("noOutstandingCredit")}</p>
          ) : (
            <ul className="divide-y">
              {shown.map((r) => (
                <li key={r.customer.id}>
                  <button type="button" onClick={() => setPaying(r)} className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-left text-base">
                    <span className="truncate font-semibold">{r.customer.name}</span>
                    <Money value={r.balance} className="font-bold text-loss" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <PaymentDialog
        prefill={prefill}
        onSaved={onSaved}
        customer={paying?.customer ?? null}
        balance={paying?.balance ?? 0}
        items={paying ? customerDebtItems(paying.customer.id, sales.data ?? [], payments.data ?? [], paying.customer, allocations.data ?? []) : []}
        onOpenChange={(o) => { if (!o) { setPaying(null); setSearch(""); onOpenChange(false); } }}
      />
    </>
  );
}
