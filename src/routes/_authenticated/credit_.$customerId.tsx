import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Phone } from "lucide-react";
import { PageHeader } from "@/components/shop/AppShell";
import { CustomerControls, DeleteCreditSale } from "@/components/shop/CustomerControls";
import { DebtItemsList, QuickDebtForm } from "@/components/shop/DebtItems";
import { Money } from "@/components/shop/Money";
import { creditLimitCheck, customerBalances, customerDebtItems, itemsRevenue } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { creditSalesQuery, customersQuery, paymentsQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/credit_/$customerId")({
  head: () => ({
    meta: [
      { title: "Customer debt items — Murad Shop" },
      { name: "description", content: "Review itemized customer debt, payments and remaining balances." },
      { property: "og:title", content: "Customer debt items — Murad Shop" },
      { property: "og:description", content: "Review itemized customer debt, payments and remaining balances." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomerPage,
});

function CustomerPage() {
  const { customerId } = Route.useParams();
  const navigate = useNavigate();
  const { t, lang } = useI18n();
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
  const debtItems = customerDebtItems(customerId, mySales, myPays);
  const history = [
    ...mySales.map((s) => ({ id: s.id, date: s.sale_date, created: s.created_at, kind: "sale" as const, sale: s })),
    ...myPays.map((p) => ({ id: p.id, date: p.paid_on, created: p.created_at, kind: "payment" as const, payment: p })),
  ].sort((a, z) => (z.date + z.created).localeCompare(a.date + a.created));

  return (
    <div className="overflow-visible pb-36 md:pb-0">
      <Link to="/credit" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground">
        <ArrowLeft className="size-4" /> {t("creditDebts")}
      </Link>
      <PageHeader title={customer.name} />
      <div className="mb-4 flex flex-wrap gap-2"><CustomerControls customer={customer} onRemoved={() => navigate({ to: "/credit" })} /></div>
      <p className="mb-3 text-xs text-muted-foreground">#{customer.id.slice(0, 8)}{customer.archived ? ` · ${t("archivedCustomer")}` : ""}</p>
      {customer.phone ? (
        <a href={`tel:${customer.phone}`} className="-mt-3 mb-4 inline-flex items-center gap-1 text-sm text-primary"><Phone className="size-4" /> {customer.phone}</a>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("balance")}><Money value={b.balance} className={cn("text-xl font-bold", b.balance > 0 && "text-loss")} /></Stat>
        <Stat label={t("limitLabel")}>{limit.hasLimit ? <Money value={Number(customer.credit_limit)} className="text-xl font-bold" /> : <span className="text-xl font-bold">—</span>}</Stat>
        <Stat label={t("remainingCredit")}>{limit.hasLimit ? <Money value={limit.remaining} className={cn("text-xl font-bold", limit.remaining <= 0 && "text-loss")} /> : <span className="text-xl font-bold">∞</span>}</Stat>
        <Stat label={t("paidBack")}><Money value={b.paid} className="text-xl font-bold" /></Stat>
      </div>

      <div className="mt-5">
        {!customer.archived && <QuickDebtForm customerId={customerId} />}
        <p className="mt-2 text-xs text-muted-foreground">{t("debtPaymentOrder")}</p>
      </div>

      <h2 className="mb-2 mt-6 font-semibold">{t("history")}</h2>
      {history.length === 0 ? <p className="text-sm text-muted-foreground">{t("noHistory")}</p> : (
        <ul className="space-y-3">
          {history.map((h) => (
            <li key={h.id} className="rounded-xl border bg-card p-3 text-sm">
              {h.kind === "sale" ? (
                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="font-semibold">{t("creditSale")} · {formatDate(h.date, lang)}</p>
                    <Money value={itemsRevenue(h.sale.sale_items)} className="font-semibold" />
                  </div>
                  <DebtItemsList items={debtItems.filter((i) => i.saleId === h.sale.id)} />
                  <DeleteCreditSale saleId={h.sale.id} />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{t("payment")} · {formatDate(h.date, lang)}</p>
                    <p className="text-muted-foreground">{h.payment.method}</p>
                  </div>
                  <Money value={-Number(h.payment.amount)} signed className="font-semibold" />
                </div>
              )}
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
