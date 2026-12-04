import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Phone } from "lucide-react";
import { PageHeader } from "@/components/shop/AppShell";
import { Money } from "@/components/shop/Money";
import { creditLimitCheck, customerBalances, itemsRevenue } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { creditSalesQuery, customersQuery, paymentsQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/credit_/$customerId")({
  component: CustomerPage,
});

function CustomerPage() {
  const { customerId } = Route.useParams();
  const { t } = useI18n();
  const customers = useQuery(customersQuery());
  const sales = useQuery(creditSalesQuery());
  const payments = useQuery(paymentsQuery());
  const customer = customers.data?.find((c) => c.id === customerId);
  if (customers.isPending || sales.isPending || payments.isPending) return <p className="text-muted-foreground">{t("loading")}</p>;
  if (!customer) return <p>{t("customerNotFound")}</p>;
  const mySales = (sales.data ?? []).filter((s) => s.customer_id === customerId);
  const myPays = (payments.data ?? []).filter((p) => p.customer_id === customerId);
  const b = customerBalances([customerId], mySales, myPays)[customerId]!;
  const limit = creditLimitCheck(b.balance, customer.credit_limit);
  const history = [
    ...mySales.map((s) => ({ id: s.id, date: s.sale_date, created: s.created_at, kind: "sale" as const, amount: itemsRevenue(s.sale_items), label: s.sale_items.map((i) => `${i.quantity} × ${i.item_name}`).join(", ") })),
    ...myPays.map((p) => ({ id: p.id, date: p.paid_on, created: p.created_at, kind: "payment" as const, amount: Number(p.amount), label: p.method })),
  ].sort((a, z) => (z.date + z.created).localeCompare(a.date + a.created));

  return (
    <div>
      <Link to="/credit" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground">
        <ArrowLeft className="size-4" /> {t("creditDebts")}
      </Link>
      <PageHeader title={customer.name} />
      {customer.phone ? (
        <a href={`tel:${customer.phone}`} className="-mt-3 mb-4 inline-flex items-center gap-1 text-sm text-primary"><Phone className="size-4" /> {customer.phone}</a>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("balance")}><Money value={b.balance} className={cn("text-xl font-bold", b.balance > 0 && "text-loss")} /></Stat>
        <Stat label={t("limitLabel")}>{limit.hasLimit ? <Money value={Number(customer.credit_limit)} className="text-xl font-bold" /> : <span className="text-xl font-bold">—</span>}</Stat>
        <Stat label={t("remainingCredit")}>{limit.hasLimit ? <Money value={limit.remaining} className={cn("text-xl font-bold", limit.remaining <= 0 && "text-loss")} /> : <span className="text-xl font-bold">∞</span>}</Stat>
        <Stat label={t("paidBack")}><Money value={b.paid} className="text-xl font-bold" /></Stat>
      </div>
      <h2 className="mt-6 mb-2 font-semibold">{t("history")}</h2>
      {history.length === 0 ? <p className="text-sm text-muted-foreground">{t("noHistory")}</p> : (
        <ul className="divide-y rounded-xl border bg-card">
          {history.map((h) => (
            <li key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">{h.kind === "sale" ? t("creditSale") : t("payment")} · {h.date}</p>
                <p className="truncate text-muted-foreground">{h.label}</p>
              </div>
              <Money value={h.kind === "sale" ? h.amount : -h.amount} signed className={cn("font-semibold", h.kind === "payment" && "text-primary")} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="rounded-xl border bg-card p-3 shadow-soft"><p className="text-xs text-muted-foreground">{label}</p>{children}</div>;
}
