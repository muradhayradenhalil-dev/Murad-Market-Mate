import { canSetLimits } from "@/lib/roles";
import { explainError } from "@/lib/errors";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MessageCircle, MessageSquare, Send, CreditCard, HandCoins, Phone, Trash2, TrendingUp, UserPlus, Wallet } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { searchCustomers } from "@/lib/customer-search";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { CreditDeadlines } from "@/components/shop/CreditDeadlines";
import { CustomerStatementButton } from "@/components/shop/CustomerStatementButton";
import { CustomerControls, DeleteCreditSale } from "@/components/shop/CustomerControls";
import { CustomerDialog } from "@/components/shop/CustomerDialog";
import { DebtItemsList, QuickDebtForm } from "@/components/shop/DebtItems";
import { MethodBadge } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { PaymentDialog } from "@/components/shop/PaymentDialog";
import { StatCard } from "@/components/shop/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { creditLimitCheck, customerBalances, customerDebtItems, itemsRevenue, reliabilityByCustomer, type CustomerBalance, type ReliabilityTag } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { messageShopName } from "@/lib/customer-messages";
import { useI18n } from "@/lib/i18n";
import {
  creditSalesQuery,
  customersQuery,
  setCreditLimit,
  deleteRow,
  paymentsQuery,
  shopProfileQuery,
  type Customer,
  type DebtPayment,
  type SaleWithItems, allocationsQuery, type PaymentAllocation } from "@/lib/shop-data";
import { ReliabilityBadge } from "@/components/shop/ReliabilityBadge";
import { cn } from "@/lib/utils";
import { reminderMessage, smsLink, telegramLink, whatsappLink } from "@/lib/reminders";
import { AgingBadge, CreditAgeAlerts, CreditAging } from "@/components/shop/CreditAging";
import { CreditFollowUp } from "@/components/shop/CreditFollowUp";
import { InstallmentPlan } from "@/components/shop/InstallmentPlan";
import { agingBucket } from "@/lib/finance";
import { todayISO } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/credit")({
  head: () => ({
    meta: [
      { title: "Credit & debts — Murad Market Mate" },
      { name: "description", content: "Track credit sales, customer debts, repayments and credit profit." },
      { property: "og:title", content: "Credit & debts — Murad Market Mate" },
      { property: "og:description", content: "Track credit sales, customer debts, repayments and credit profit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CreditPage,
});

function CreditPage() {
  const { t } = useI18n();
  const { role } = Route.useRouteContext();
  const customers = useQuery(customersQuery());
  const sales = useQuery(creditSalesQuery());
  const payments = useQuery(paymentsQuery());
  const allocations = useQuery(allocationsQuery());
  const tags = useMemo(() => reliabilityByCustomer(customers.data ?? [], sales.data ?? [], payments.data ?? [], todayISO()), [customers.data, sales.data, payments.data]);
  const [addOpen, setAddOpen] = useState(false);
  const [paying, setPaying] = useState<{ customer: Customer; balance: number } | null>(null);

  const balances = useMemo(
    () =>
      customerBalances(
        (customers.data ?? []).map((c) => c.id),
        sales.data ?? [],
        payments.data ?? [],
        customers.data ?? [],
      ),
    [customers.data, sales.data, payments.data],
  );

  const rows = useMemo(
    () =>
      (customers.data ?? [])
        .map((c) => ({ customer: c, b: balances[c.id] as CustomerBalance }))
        .filter((r) => r.b)
        .sort((a, z) => z.b.balance - a.b.balance),
    [customers.data, balances],
  );
  const [showArchived, setShowArchived] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const deferredSearch = useDeferredValue(customerSearch);
  const shownRows = useMemo(() => {
    const activeRows = rows.filter((r) => Boolean(r.customer.archived) === showArchived);
    if (!deferredSearch.trim()) return activeRows;
    const hits = searchCustomers(activeRows.map((r) => r.customer), deferredSearch);
    const byId = new Map(rows.map((r) => [r.customer.id, r]));
    return hits.flatMap((c) => { const r = byId.get(c.id); return r ? [r] : []; });
  }, [rows, deferredSearch, showArchived]);

  const totals = rows.reduce(
    (acc, r) => ({
      outstanding: acc.outstanding + Math.max(0, r.b.balance),
      credit: acc.credit + r.b.creditTotal,
      profit: acc.profit + r.b.profit,
    }),
    { outstanding: 0, credit: 0, profit: 0 },
  );

  const alerts = rows.filter(({ customer, b }) => { const info = creditLimitCheck(b.balance, customer.credit_limit); return info.hasLimit && info.remaining <= 0; });

  return (
    <div className="overflow-visible pb-36 md:pb-0">
      <PageHeader
        title={t("creditDebts")}
        action={
          <Button variant="hero" size="lg" onClick={() => setAddOpen(true)}>
            <UserPlus /> {t("addCustomer")}
          </Button>
        }
      />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="col-span-2 md:col-span-1">
          <StatCard label={t("outstandingDebt")} value={totals.outstanding} icon={Wallet} tone="warn" />
        </div>
        <StatCard label={t("creditSalesTotal")} value={totals.credit} icon={CreditCard} />
        <StatCard label={t("creditProfit")} value={totals.profit} icon={TrendingUp} signed />
      </section>

      {role === "owner" ? <div className="mt-4"><CreditAgeAlerts /></div> : null}
      <CreditDeadlines />
      {role === "owner" ? <CreditFollowUp /> : null}
      <CreditAging />
      {alerts.length > 0 ? <section role="status" className="mt-4 border-l-4 border-destructive bg-destructive/10 p-4"><h2 className="font-semibold">{t("creditAlerts")}</h2><ul className="mt-2 space-y-1 text-sm">{alerts.map(({ customer, b }) => <li key={customer.id}>{customer.name} · {t(creditLimitCheck(b.balance, customer.credit_limit).over ? "overLimit" : "atLimit")} · <Money value={b.balance} /></li>)}</ul></section> : null}
      <div className="mb-3 mt-6 flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{t(showArchived ? "archivedCustomers" : "customers")}</h2><Button variant="outline" size="sm" aria-pressed={showArchived} onClick={() => setShowArchived((v) => !v)}>{t(showArchived ? "customers" : "archivedCustomers")}</Button></div>
      {rows.length > 0 ? <Input type="search" className="mb-3 bg-card" aria-label={t("searchCustomers")} placeholder={t("searchCustomers")} value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} /> : null}
      {shownRows.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card/60 p-8 text-center text-sm text-muted-foreground">
          {customers.isLoading ? t("loading") : rows.length ? t("noMatchingCustomers") : t("noCustomers")}
        </p>
      ) : (
        <div className="space-y-3">
          {shownRows.map(({ customer, b }) => (
            <CustomerRow
              key={customer.id}
              customer={customer}
              balance={b}
              tag={tags[customer.id]?.tag ?? "regular"}
              allocations={allocations.data ?? []}
              sales={(sales.data ?? []).filter((s) => s.customer_id === customer.id)}
              payments={(payments.data ?? []).filter((p) => p.customer_id === customer.id)}
              onPay={() => setPaying({ customer, balance: b.balance })}
            />
          ))}
        </div>
      )}

      <CustomerDialog open={addOpen} onOpenChange={setAddOpen} />
      <PaymentDialog
        customer={paying?.customer ?? null}
        balance={paying?.balance ?? 0}
        onOpenChange={(o) => !o && setPaying(null)}
        items={paying ? customerDebtItems(paying.customer.id, sales.data ?? [], payments.data ?? [], paying.customer, allocations.data ?? []) : []}
      />
    </div>
  );
}

function CustomerRow({
  customer,
  balance,
  tag,
  allocations,
  sales,
  payments,
  onPay,
}: {
  tag: ReliabilityTag;
  allocations: PaymentAllocation[];
  customer: Customer;
  balance: CustomerBalance;
  sales: SaleWithItems[];
  payments: DebtPayment[];
  onPay: () => void;
}) {
  const { t, lang } = useI18n();
  const { role, permissions } = Route.useRouteContext();
  const shopAm = messageShopName(useQuery(shopProfileQuery()).data?.profile);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const owes = balance.balance > 0;
  const limitInfo = creditLimitCheck(balance.balance, customer.credit_limit);
  const debtItems = customerDebtItems(customer.id, sales, payments, customer, allocations);
  const today = todayISO();
  const oldest = debtItems.filter((i) => i.remaining > 0).map((i) => (i.date > today ? today : i.date)).sort()[0];
  const limitMut = useMutation({
    mutationFn: (v: number | null) => setCreditLimit(customer.id, v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["customers"] }),
    onError: (e) => toast.error(explainError(e, t)),
  });
  function editLimit() {
    const v = window.prompt(t("creditLimit"), customer.credit_limit ? String(customer.credit_limit) : "");
    if (v === null) return;
    const n = Number(v);
    limitMut.mutate(n > 0 ? n : null);
  }

  const history = [
    ...sales.map((s) => ({ kind: "sale" as const, date: s.sale_date, created: s.created_at, id: s.id, sale: s })),
    ...payments.map((p) => ({ kind: "payment" as const, date: p.paid_on, created: p.created_at, id: p.id, payment: p })),
  ].sort((a, z) => (z.date + z.created).localeCompare(a.date + a.created));

  const delPayment = useMutation({
    mutationFn: (id: string) => deleteRow("debt_payments", id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });


  return (
    <article className="animate-rise overflow-visible rounded-xl border bg-card shadow-soft">
      <div className="flex items-center gap-3 p-4">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-expanded={open}
        >
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold",
              owes ? "bg-credit/20 text-foreground" : "bg-secondary",
            )}
          >
            {customer.name.slice(0, 1)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{customer.name}</span>
            <ReliabilityBadge tag={tag} />
            <span className="block text-[10px] text-muted-foreground">#{customer.id.slice(0, 8)}{customer.archived ? ` · ${t("archivedCustomer")}` : ""}</span>
            {customer.phone ? (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Phone className="size-3" /> {customer.phone}
              </span>
            ) : null}
          </span>
          <ChevronDown className={cn("ml-auto size-4 shrink-0 transition-transform", open && "rotate-180")} />
        </button>
        <div className="text-right">
          <p className="text-[11px] font-semibold text-muted-foreground">{owes ? t("owes") : t("paidUp")}</p>
          {customer.credit_due_on && <p className="text-[10px] text-muted-foreground">{t("duePrefix")} {customer.credit_due_on}</p>}
          <Money value={balance.balance} className={cn("font-display text-lg font-bold", owes && "text-loss")} />
          {owes && oldest ? <p><AgingBadge bucket={agingBucket(oldest, today)} /></p> : null}
          {limitInfo.hasLimit ? (
            <p className={cn("text-[11px]", limitInfo.over ? "font-semibold text-loss" : "text-muted-foreground")}>
              {limitInfo.over ? t("overLimit") : t("limitLabel")} · <Money value={Number(customer.credit_limit)} />
            </p>
          ) : null}
        </div>
      </div>

      {open ? (
        <div className="border-t bg-muted/40 p-4">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <p className="text-muted-foreground">{t("creditSalesTotal")}</p>
              <Money value={balance.creditTotal} className="font-semibold" />
            </div>
            <div>
              <p className="text-muted-foreground">{t("paidBack")}</p>
              <Money value={balance.paid} className="font-semibold" />
            </div>

          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/credit/$customerId" params={{ customerId: customer.id }}>{t("openCustomer")}</Link>
            </Button>
            <Button variant="default" size="sm" onClick={onPay}>
              <HandCoins /> {t("recordPayment")}
            </Button>
            {canSetLimits(role) ? <Button variant="outline" size="sm" onClick={editLimit}>
              <CreditCard /> {t("setLimit")}
            </Button> : null}
            {owes && customer.phone && !customer.archived ? (
              <Button asChild variant="outline" size="sm">
                <a href={whatsappLink(customer.phone, reminderMessage(customer.name, balance.balance, shopAm, customer.credit_due_on))} target="_blank" rel="noreferrer">
                  <MessageCircle /> {t("remindWhatsapp")}
                </a>
              </Button>
            ) : null}
            {owes && customer.phone && !customer.archived ? (
              <Button asChild variant="outline" size="sm">
                <a href={smsLink(customer.phone, reminderMessage(customer.name, balance.balance, shopAm, customer.credit_due_on))}>
                  <MessageSquare /> {t("remindSms")}
                </a>
              </Button>
            ) : null}
            {owes && !customer.archived ? (
              <Button asChild variant="outline" size="sm">
                <a href={telegramLink(reminderMessage(customer.name, balance.balance, shopAm, customer.credit_due_on))} target="_blank" rel="noreferrer">
                  <Send /> {t("remindTelegram")}
                </a>
              </Button>
            ) : null}
            <CustomerStatementButton customer={customer} sales={sales} paid={balance.paid} balance={balance.balance} />
            <CustomerControls customer={customer} balance={balance.balance} />
          </div>

          <InstallmentPlan customer={customer} balance={balance.balance} payments={payments} />
          <div className="mt-4">
            {!customer.archived && permissions.record_credit && <QuickDebtForm customerId={customer.id} />}
            <p className="mt-2 text-xs text-muted-foreground">{t("debtPaymentOrder")}</p>
            {Number(customer.balance_adjustment) !== 0 && <p className="mt-2 text-sm">{t("balanceCorrection")}: <Money value={Number(customer.balance_adjustment)} signed /></p>}
            {Number(customer.balance_adjustment) > 0 && <DebtItemsList items={debtItems.filter((i) => i.saleId === "balance-correction").map((i) => ({ ...i, itemName: t("balanceCorrection") }))} editable={false} />}
          </div>

          <ul className="mt-4 space-y-2">
            {history.length === 0 ? <li className="text-sm text-muted-foreground">{t("noHistory")}</li> : null}
            {history.map((h) =>
              h.kind === "sale" ? (
                <li key={h.id} className="rounded-lg bg-card p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <MethodBadge method="credit" />
                      <span className="text-xs text-muted-foreground">{formatDate(h.date, lang)}</span>
                    </span>
                    <Money value={itemsRevenue(h.sale.sale_items)} className="font-semibold" />
                  </div>
                  <div className="mt-3">
                    <DebtItemsList items={debtItems.filter((i) => i.saleId === h.sale.id)} />
                  </div>
                  <DeleteCreditSale saleId={h.sale.id} />

                </li>
              ) : (
                <li key={h.id} className="flex items-center justify-between gap-2 rounded-lg bg-card p-3 text-sm">
                  <span className="flex items-center gap-2">
                    <MethodBadge method={h.payment.method} />
                    <span className="text-xs text-muted-foreground">
                      {t("payment")} · {formatDate(h.date, lang)}
                    </span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Money value={-Number(h.payment.amount)} className="font-semibold text-profit" />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("delete")}
                      onClick={() => window.confirm(t("confirmDelete")) && delPayment.mutate(h.id)}
                    >
                      <Trash2 />
                    </Button>
                  </span>
                </li>
              ),
            )}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
