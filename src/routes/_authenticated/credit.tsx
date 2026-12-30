import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { HandCoins, Phone, PhoneOff, Search, UserPlus } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/shop/AppShell";
import { OverdueChip, PromiseChip, ReliabilityLine, shortDay } from "@/components/shop/CreditStatus";
import { CustomerDialog } from "@/components/shop/CustomerDialog";
import { Money } from "@/components/shop/Money";
import { PaymentDialog } from "@/components/shop/PaymentDialog";
import { PaymentsToCheck } from "@/components/shop/PaymentsToCheck";
import { RemindAllOverdue } from "@/components/shop/RemindDialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreditOverview } from "@/hooks/use-credit-overview";
import { COLLECT_FILTERS, collectionList, collectionTotals, lastCreditView, matchesFilter, type CollectionRow, type CreditSearch } from "@/lib/credit-collection";
import { explainError } from "@/lib/errors";
import { AGING_BUCKETS, creditAgingReport, customerDebtItems, weeklyCreditSummary } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { allocationsQuery, creditSalesQuery, customersQuery, paymentsQuery, type Customer } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/credit")({
  head: () => ({
    meta: [
      { title: "Credit & debts — Murad Market Mate" },
      { name: "description", content: "See who to collect from today, remind overdue customers and record payments." },
      { property: "og:title", content: "Credit & debts — Murad Market Mate" },
      { property: "og:description", content: "See who to collect from today, remind overdue customers and record payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): CreditSearch => {
    const out: CreditSearch = {};
    const filter = COLLECT_FILTERS.find((f) => f === search["filter"]);
    const q = typeof search["q"] === "string" ? search["q"].slice(0, 80) : "";
    if (filter && filter !== "all") out.filter = filter;
    if (q) out.q = q;
    return out;
  },
  component: CreditPage,
});

const PAGE = 40;

/** One question: who do I collect from today? */
function CreditPage() {
  const { t } = useI18n();
  const view = Route.useSearch();
  const navigate = Route.useNavigate();
  const today = todayISO();
  const { rows, loading, error } = useCreditOverview();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const { data: allocations = [] } = useQuery(allocationsQuery());
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [paying, setPaying] = useState<{ customer: Customer; balance: number } | null>(null);
  const [archived, setArchived] = useState(false);
  const [text, setText] = useState(view.q ?? "");
  const [count, setCount] = useState(PAGE);
  const filter = view.filter ?? "all";
  const search = useDeferredValue(text);
  useEffect(() => setText(view.q ?? ""), [view.q]);
  useEffect(() => { lastCreditView.search = view; }, [view]);
  const change = (next: CreditSearch) => {
    setCount(PAGE);
    void navigate({ to: ".", search: { ...(next.filter && next.filter !== "all" ? { filter: next.filter } : {}), ...(next.q ? { q: next.q } : {}) }, replace: true });
  };

  const totals = useMemo(() => collectionTotals(rows), [rows]);
  const counts = useMemo(() => Object.fromEntries(COLLECT_FILTERS.map((f) => [f, rows.filter((r) => !r.customer.archived && matchesFilter(r, f, today)).length])), [rows, today]);
  const list = useMemo(() => collectionList(rows, filter, search, today, archived), [rows, filter, search, today, archived]);
  const week = useMemo(() => weeklyCreditSummary(customers, sales, payments, today, allocations), [customers, sales, payments, today, allocations]);
  const aging = useMemo(() => creditAgingReport(customers, sales, payments, today, allocations).totals, [customers, sales, payments, today, allocations]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-36 md:pb-0">
      <PageHeader title={t("creditDebts")} action={<Button variant="outline" size="lg" onClick={() => setAddOpen(true)}><UserPlus /> {t("addCustomer")}</Button>} />
      {error ? <p role="alert" className="rounded-2xl border border-destructive p-4 text-destructive">{explainError(error, t)}</p> : null}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Total className="col-span-2 md:col-span-1" big label={t("totalOwed")} note={`${totals.owing} ${t("customersCount")}`} loading={loading}><Money value={totals.owed} /></Total>
        <Total label={t("custFilter_overdue")} note={`${totals.overdueCount} ${t("customersCount")}`} loading={loading}><Money value={totals.overdue} className={cn(totals.overdue > 0 && "text-loss")} /></Total>
        <Total label={t("weekCollected")} note={t("last7DaysNote")} loading={loading}><Money value={week.collected} className="text-profit" /></Total>
      </dl>

      <PaymentsToCheck />

      <RemindAllOverdue className="w-full border-credit bg-credit/15" />

      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" className="h-12 bg-card pl-10 text-base" aria-label={t("searchCustomers")} placeholder={t("searchCustomers")} value={text} onChange={(e) => { setText(e.target.value); change({ ...view, q: e.target.value }); }} />
        </div>
        {archived ? null : (
          <div role="group" aria-label={t("customers")} className="flex flex-wrap gap-2">
            {COLLECT_FILTERS.map((f) => (
              <Button key={f} type="button" variant={filter === f ? "default" : "outline"} className="h-10 rounded-full px-3" aria-pressed={filter === f} onClick={() => change({ ...view, filter: f })}>{t(`collect_${f}`)} <span className="num opacity-75">{loading ? "…" : counts[f]}</span></Button>
            ))}
          </div>
        )}
      </div>

      {archived ? <h2 className="text-lg font-bold">{t("archivedCustomers")}</h2> : null}
      {loading ? <p className="p-6 text-center text-muted-foreground">{t("loading")}</p> : list.length === 0 && !error ? (
        <p className="rounded-2xl border bg-card p-8 text-center text-muted-foreground">{t(!rows.length ? "noCustomers" : search.trim() ? "noMatchingCustomers" : "collectNobody")}</p>
      ) : (
        <ul className="space-y-3" data-testid="collect-list">
          {list.slice(0, count).map((r) => <CustomerRow key={r.customer.id} row={r} onPay={() => setPaying({ customer: r.customer, balance: r.balance })} onAddPhone={() => setEditing(r.customer)} />)}
        </ul>
      )}
      {list.length > count ? <Button type="button" variant="outline" className="h-12 w-full" onClick={() => setCount(count + PAGE)}>{t("showMore")} ({list.length - count})</Button> : null}

      <details className="rounded-2xl border bg-card p-4 shadow-soft">
        <summary className="cursor-pointer text-base font-semibold">{t("creditMore")}</summary>
        <h3 className="mt-4 text-sm font-semibold">{t("creditAging")}</h3>
        <dl className="mt-1 divide-y">{AGING_BUCKETS.map((b) => <div key={b} className="flex justify-between gap-3 py-2"><dt>{t(`aging_${b}`)}</dt><dd><Money value={aging[b]} className="font-bold" /></dd></div>)}</dl>
        <h3 className="mt-4 text-sm font-semibold">{t("weekPayers")} · {t("last7DaysNote")}</h3>
        {week.payers.length === 0 ? <p className="mt-1 text-muted-foreground">{t("weekNoPayments")}</p> : (
          <ul className="mt-1 divide-y">{week.payers.map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2"><Link to="/credit/$customerId" params={{ customerId: p.id }} className="min-w-0 truncate underline">{p.name}</Link><Money value={p.amount} className="font-semibold text-profit" /></li>)}</ul>
        )}
      </details>
      <button type="button" className="py-2 text-sm font-semibold text-muted-foreground underline" onClick={() => { setArchived(!archived); setCount(PAGE); }}>{t(archived ? "backToActive" : "archivedCustomers")}</button>

      <CustomerDialog open={addOpen} onOpenChange={setAddOpen} />
      {editing ? <CustomerDialog open customer={editing} onOpenChange={(o) => !o && setEditing(null)} /> : null}
      <PaymentDialog
        customer={paying?.customer ?? null}
        balance={paying?.balance ?? 0}
        onOpenChange={(o) => !o && setPaying(null)}
        items={paying ? customerDebtItems(paying.customer.id, sales.filter((s) => s.customer_id === paying.customer.id), payments.filter((p) => p.customer_id === paying.customer.id), paying.customer, allocations) : []}
      />
    </div>
  );
}

function Total({ label, note, loading, big, className, children }: { label: string; note: string; loading: boolean; big?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 rounded-2xl border bg-card px-4 py-3 shadow-soft", className)}>
      <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 font-bold tracking-tight", big ? "text-3xl md:text-xl" : "text-xl")}>{loading ? "…" : children}</dd>
      <dd className="text-sm text-muted-foreground">{loading ? "" : note}</dd>
    </div>
  );
}

function CustomerRow({ row, onPay, onAddPhone }: { row: CollectionRow<Customer>; onPay: () => void; onAddPhone: () => void }) {
  const { t, lang } = useI18n();
  const { customer: c, balance, overdue, overdueDays, dueOn, promise } = row;
  const owes = balance > 0;
  return (
    <li className={cn("overflow-hidden rounded-2xl border bg-card shadow-soft", overdue && "border-l-4 border-l-destructive")}>
      <Link to="/credit/$customerId" params={{ customerId: c.id }} className="block space-y-1.5 p-4 pb-3 active:bg-muted">
        <span className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
          <span className="min-w-0 break-words text-lg font-bold leading-snug">{c.name}</span>
          <Money value={balance} className={cn("text-xl font-extrabold", owes && "text-loss")} />
        </span>
        {overdue || promise || (dueOn && owes) ? (
          <span className="flex flex-wrap items-center gap-2">
            {overdue ? <OverdueChip days={overdueDays} /> : null}
            {promise ? <PromiseChip promise={promise} /> : null}
            {!overdue && !promise && dueOn ? <span className="text-sm text-muted-foreground">{t("duePrefix")} {shortDay(dueOn, lang)}</span> : null}
          </span>
        ) : null}
        <ReliabilityLine reliability={row.reliability} />
        {c.phone ? <span className="num block text-sm text-muted-foreground">{c.phone}</span> : null}
      </Link>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 px-4 pb-4">
        {c.phone ? <Button asChild variant="outline" className="h-12 px-2 text-base"><a href={`tel:${c.phone}`}><Phone /> {t("callCustomer")}</a></Button> : <Button type="button" variant="outline" className="h-12 px-2 text-base text-muted-foreground" onClick={onAddPhone}><PhoneOff /> {t("addPhone")}</Button>}
        <Button type="button" className="h-12 px-2 text-base" onClick={onPay}><HandCoins /> {t("receivePayment")}</Button>
      </div>
    </li>
  );
}
