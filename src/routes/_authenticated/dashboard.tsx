import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronRight, HandCoins, LockKeyhole, Plus, ReceiptText, ScanLine, type LucideIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAccountName } from "@/components/shop/AccountTitle";
import { ExpenseDialog } from "@/components/shop/ExpenseDialog";
import { methodIcon, methodLabelKey } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { NewSaleDialog } from "@/components/shop/NewSaleDialog";
import { ProfitDetails } from "@/components/shop/ProfitDetails";
import { PushAlertsButton } from "@/components/shop/PushAlertsButton";
import { ReceivePaymentDialog } from "@/components/shop/ReceivePaymentDialog";
import { RecurringPayments } from "@/components/shop/RecurringPayments";
import { supabase } from "@/integrations/supabase/client";
import { useCreditOverview } from "@/hooks/use-credit-overview";
import { collectionTotals } from "@/lib/credit-collection";
import { accountDayReport, PAYMENT_METHODS, shopOverview, stockStatus, summarize } from "@/lib/finance";
import { useModules } from "@/hooks/use-modules";
import { addDays, formatDate, formatMoney, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { canOpen, canSetLimits } from "@/lib/roles";
import {
  loansQuery,
  paymentsQuery,
  accountTxnsQuery,
  dayClosedQuery,
  equbEntriesQuery,
  moneyAccountsQuery,
  salesRangeQuery,
  shopProfileQuery,
  spreadExpensesQuery,
  stockOverviewQuery,
} from "@/lib/shop-data";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Murad Market Mate" },
      { name: "description", content: "Today's sales, profit, money in, what needs attention and balances." },
      { property: "og:title", content: "Dashboard — Murad Market Mate" },
      { property: "og:description", content: "Today's sales, profit, money in, what needs attention and balances." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const card = "rounded-3xl border bg-card p-5 shadow-soft";
const LIST = 5;

function Dashboard() {
  const { t, lang } = useI18n();
  const { role, permissions } = Route.useRouteContext();
  const day = todayISO();
  const from = addDays(day, -6);
  const [saleOpen, setSaleOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [profitMode, setProfitMode] = useState<"gross" | "net" | null>(null);
  const seeCredit = permissions.see_credit;
  const modules = useModules();
  const accName = useAccountName();
  const seeMoney = canOpen(role, "/accounts", permissions);

  const sales = useQuery(salesRangeQuery(from, day));
  const expenses = useQuery(spreadExpensesQuery(day, day));
  const stockList = useQuery(stockOverviewQuery());
  const equbList = useQuery({ ...equbEntriesQuery(), enabled: seeMoney });
  const accounts = useQuery({ ...moneyAccountsQuery(), enabled: seeMoney });
  const txns = useQuery({ ...accountTxnsQuery(), enabled: seeMoney });
  const lowList = useQuery({
    queryKey: ["products", "low-list"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("low_stock_products").select("id,name,stock,unit,low_stock_alert").order("stock").order("id").limit(LIST);
      if (error) throw error;
      return data;
    },
  });

  const { data: dayClosed } = useQuery(dayClosedQuery(day));
  const loading = sales.isLoading || expenses.isLoading;
  const daySales = useMemo(() => (sales.data ?? []).filter((s) => s.sale_date === day), [sales.data, day]);
  const dayExpenses = useMemo(() => expenses.data ?? [], [expenses.data]);
  const { data: shop } = useQuery(shopProfileQuery());
  const showNet = permissions.see_profit && canOpen(role, "/expenses", permissions) && (shop?.profile?.daily_net_profit ?? false);
  const summary = useMemo(() => summarize(daySales, dayExpenses, []), [daySales, dayExpenses]);
  const overview = useMemo(() => shopOverview(stockList.data ?? [], equbList.data ?? []), [stockList.data, equbList.data]);

  // Counts only: the customers themselves are listed on the Credit page.
  const { rows: creditRows, loading: creditLoading } = useCreditOverview(seeCredit);
  const credit = useMemo(() => ({ ...collectionTotals(creditRows), near: creditRows.filter((r) => !r.overdue && (r.ageDays ?? 0) >= 25).length }), [creditRows]);

  const balances = useMemo(() => {
    const report = accountDayReport(accounts.data ?? [], txns.data ?? [], day);
    return (accounts.data ?? []).map((a) => ({ id: a.id, account: a, current: report[a.id]?.current ?? 0 }));
  }, [accounts.data, txns.data, day]);
  const balanceTotal = balances.reduce((s, a) => s + a.current, 0);

  const chart = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(from, i);
        const revenue = summarize((sales.data ?? []).filter((x) => x.sale_date === d), [], []).revenue;
        return { day: formatDate(d, lang, { weekday: "short", day: undefined, month: undefined, year: undefined }), revenue };
      }),
    [from, sales.data, lang],
  );
  const average = Math.round((chart.reduce((s, c) => s + c.revenue, 0) / 7) * 100) / 100;

  const stockProblems = overview.low + overview.out;
  const { data: payments = [] } = useQuery({ ...paymentsQuery(), enabled: seeCredit });
  const toCheck = seeCredit && canSetLimits(role) ? payments.filter((p) => p.needs_check) : [];
  const { data: loans = [] } = useQuery({ ...loansQuery(), enabled: role === "owner" });
  const loansToCheck = role === "owner" ? loans.filter((l) => l.needs_check) : [];
  const attention = loansToCheck.length + toCheck.length + credit.overdueCount + credit.near + stockProblems;

  const quick: { label: string; icon: LucideIcon; show: boolean; onClick?: () => void; to?: "/scan" }[] = [
    { label: t("newSale"), icon: Plus, show: true, onClick: () => setSaleOpen(true) },
    { label: t("scanBarcode"), icon: ScanLine, show: modules.scan && canOpen(role, "/scan", permissions), to: "/scan" },
    { label: t("receivePayment"), icon: HandCoins, show: seeCredit, onClick: () => setPayOpen(true) },
    { label: t("addExpense"), icon: ReceiptText, show: canOpen(role, "/expenses", permissions), onClick: () => setExpenseOpen(true) },
  ];
  const quickTile = "flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-3xl border bg-card px-1 py-3 text-center text-sm font-semibold leading-tight shadow-soft active:bg-muted";

  return (
    <div className="mx-auto max-w-3xl space-y-5 text-base">
      <h1 className="sr-only">{t("dashboard")}</h1>

      {/* 1. Today */}
      <section aria-label={t("todaySales")} className="relative overflow-hidden rounded-3xl surface-hero p-5 pb-7">
        <p className="text-base font-semibold opacity-85">{t("todaySales")} · {formatDate(day, lang)}</p>
        <p className="num mt-1 text-5xl font-extrabold tracking-tight" data-testid="today-sales">{loading ? "…" : formatMoney(summary.revenue, lang)}</p>
        <p className="mt-1 text-base opacity-85">{summary.salesCount} {t("salesCount")}</p>
        {permissions.see_profit ? (
          <button type="button" disabled={loading} onClick={() => setProfitMode("gross")} aria-label={t("grossProfitDetails")} className="mt-4 flex w-full items-baseline justify-between gap-3 rounded-2xl bg-primary-foreground/12 px-4 py-3 text-left">
            <span className="text-base font-semibold">{t("grossProfit")}</span>
            <span className="num text-2xl font-bold underline decoration-dotted underline-offset-4" data-testid="today-profit">{loading ? "…" : formatMoney(summary.grossProfit, lang)}</span>
          </button>
        ) : null}
        {showNet ? (
          <button type="button" disabled={loading} onClick={() => setProfitMode("net")} aria-label={t("netProfitDetails")} className="mt-2 w-full rounded-2xl bg-primary-foreground/12 px-4 py-3 text-left">
            <span className="flex items-baseline justify-between gap-3"><span className="text-base font-semibold">{t("netProfit")}</span><span className="num text-xl font-bold underline decoration-dotted underline-offset-4" data-testid="today-net">{loading ? "…" : formatMoney(summary.netProfit, lang)}</span></span>
            <span className="mt-0.5 block text-sm opacity-85">{t("todaysCosts")}: {loading ? "…" : formatMoney(summary.expenses, lang)}</span>
          </button>
        ) : null}
        <ul className="mt-3 grid grid-cols-4 gap-2" aria-label={t("byPaymentMethod")}>
          {PAYMENT_METHODS.map((m) => {
            const Icon = methodIcon[m];
            return (
              <li key={m} className="min-w-0 rounded-2xl bg-primary-foreground/12 px-1 py-2 text-center">
                <Icon className="mx-auto size-5 opacity-90" aria-hidden />
                <span className="mt-1 block truncate text-xs opacity-85">{t(methodLabelKey[m])}</span>
                <span className="num block truncate text-base font-bold" title={formatMoney(summary.byMethod[m], lang)}>
                  {loading ? "…" : Math.round(summary.byMethod[m]).toLocaleString("en-US")}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="tibeb absolute inset-x-0 bottom-0" aria-hidden />
      </section>

      {/* 2. Quick buttons */}
      <ul className="grid grid-cols-4 gap-3">
        {quick.filter((q) => q.show).map((q) => {
          const inner = (
            <>
              <span className="flex size-11 items-center justify-center rounded-full bg-primary/12 text-primary"><q.icon className="size-6" aria-hidden /></span>
              {q.label}
            </>
          );
          return (
            <li key={q.label}>
              {q.to ? <Link to={q.to} className={quickTile}>{inner}</Link> : <button type="button" onClick={q.onClick} className={quickTile}>{inner}</button>}
            </li>
          );
        })}
      </ul>

      {canOpen(role, "/closing", permissions) ? (
        <Button asChild variant="outline" size="lg" className="w-full bg-card">
          <Link to="/closing"><LockKeyhole /> {t(dayClosed ? "closingSaved" : "closeDay")}</Link>
        </Button>
      ) : null}

      {/* 3. Needs attention */}
      <details className="group rounded-3xl border border-credit/50 bg-credit/15 shadow-soft">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-5 text-lg font-bold [&::-webkit-details-marker]:hidden">
          <AlertTriangle className="size-6 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{t("needsAttention")}</span>
          <span data-testid="attention-count" className={cn("num rounded-full px-3 py-1 text-base", attention > 0 ? "bg-credit text-accent-foreground" : "bg-card text-muted-foreground")}>{creditLoading ? "…" : attention}</span>
          <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 px-5 pb-5">
          {attention === 0 && !creditLoading ? <p>{t("nothingNeedsAttention")}</p> : null}
          {loansToCheck.length > 0 ? (
            <Link to="/loans" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4">
              <span><span className="block text-base font-bold">{t("loansToCheck")}</span><span className="mt-0.5 block"><span className="num">{loansToCheck.length}</span> · <Money value={loansToCheck.reduce((s, l) => s + Number(l.amount), 0)} className="font-bold" /></span></span>
              <ChevronRight className="size-5" aria-hidden />
            </Link>
          ) : null}
          {toCheck.length > 0 ? <CreditLine title={t("checkTitle")}><span className="num">{toCheck.length}</span> · <Money value={toCheck.reduce((s, p) => s + Number(p.amount), 0)} className="font-bold" /></CreditLine> : null}
          {credit.overdueCount > 0 ? <CreditLine filter="overdue" title={t("overdueCredit")} danger><span className="num">{credit.overdueCount}</span> {t("customersCount")} · <Money value={credit.overdue} className="font-bold" /></CreditLine> : null}
          {credit.near > 0 ? <CreditLine filter="week" title={t("creditNear30")}><span className="num">{credit.near}</span> {t("customersCount")}</CreditLine> : null}
          {stockProblems > 0 ? (
            <AttentionGroup title={t("lowStock")} danger={overview.out > 0} summary={<><span className="num">{overview.low}</span> {t("lowStock")} · <span className={cn("num", overview.out > 0 && "font-bold text-loss")}>{overview.out} {t("outOfStock")}</span></>}>
              {(lowList.data ?? []).map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2">
                  <span className="truncate font-semibold">{p.name}</span>
                  <span className={cn("num font-bold", stockStatus(p.stock ?? 0, p.low_stock_alert ?? 0) === "out" && "text-loss")}>{Number(p.stock ?? 0)} {p.unit ?? ""}</span>
                </li>
              ))}
              <li className="pt-2"><Link to="/inventory" className="font-semibold text-primary underline">{t("seeAll")}</Link></li>
            </AttentionGroup>
          ) : null}
        </div>
      </details>

      {/* 4. Cash and bank balances */}
      {seeMoney ? (
        <section className={card} aria-label={t("cashBankBalances")}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-bold">{t("cashBankBalances")}</h2>
            <Link to="/accounts" className="shrink-0 font-semibold text-primary underline">{t("seeAll")}</Link>
          </div>
          {accounts.isLoading ? (
            <p className="mt-3 text-muted-foreground">{t("loading")}</p>
          ) : balances.length === 0 ? (
            <p className="mt-3 text-muted-foreground">{t("noAccounts")}</p>
          ) : (
            <>
              <ul className="mt-2 divide-y">
                {balances.map((a) => (
                  <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2.5">
                    <span className="min-w-0"><span className="block truncate font-semibold">{accName(a.account)}</span><span className="num block truncate text-sm text-muted-foreground">{a.account.number}</span></span>
                    <Money value={a.current} className="text-lg font-bold" />
                  </li>
                ))}
              </ul>
              <p className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t pt-3 font-semibold">
                <span>{t("total")}</span>
                <Money value={balanceTotal} className="text-2xl font-extrabold text-primary" />
              </p>
            </>
          )}
        </section>
      ) : null}

      {/* 5. Last 7 days */}
      <section className={card} aria-label={t("last7Days")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">{t("last7Days")}</h2>
          <p className="text-muted-foreground">{t("average")}: <Money value={average} className="font-bold text-foreground" /></p>
        </div>
        <div className="mt-4 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ left: -8, right: 8, top: 8 }}>
              <defs>
                <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={13} />
              <YAxis tickLine={false} axisLine={false} fontSize={13} width={56} />
              <Tooltip
                formatter={(v: number) => formatMoney(v, lang)}
                contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 14 }}
              />
              <ReferenceLine y={average} stroke="var(--accent-foreground)" strokeDasharray="4 5" strokeOpacity={0.6} />
              <Area type="monotone" dataKey="revenue" name={t("revenue")} stroke="var(--primary)" strokeWidth={3} fill="url(#salesFill)" isAnimationActive={false} dot={{ r: 3, fill: "var(--primary)" }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 6. More details */}
      <details className={cn(card, "group p-0")}>
        <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 p-5 text-lg font-bold [&::-webkit-details-marker]:hidden">
          {t("moreDetails")}
          <ChevronDown className="size-5 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 px-5 pb-5">
          <dl className="divide-y">
            {seeMoney ? <Row label={`${t("equb")} · ${t("equbPaid")}`} value={overview.equbPaid} /> : null}
            {seeMoney ? <Row label={`${t("equb")} · ${t("equbReceived")}`} value={overview.equbReceived} /> : null}
            {permissions.see_profit ? <Row label={t("stockValue")} value={overview.stockValue} /> : null}
            {seeCredit ? <Row label={t("totalDebt")} value={credit.owed} loading={creditLoading} tone="text-loss" /> : null}
          </dl>
          <PushAlertsButton />
          <RecurringPayments />
        </div>
      </details>

      <NewSaleDialog open={saleOpen} onOpenChange={setSaleOpen} defaultDate={day} />
      <ExpenseDialog open={expenseOpen} onOpenChange={setExpenseOpen} />
      {seeCredit ? <ReceivePaymentDialog open={payOpen} onOpenChange={setPayOpen} /> : null}
      {permissions.see_profit && <ProfitDetails mode={profitMode} onClose={() => setProfitMode(null)} day={day} sales={daySales} expenses={dayExpenses} total={profitMode === "net" ? summary.netProfit : summary.grossProfit} />}
    </div>
  );
}

function Row({ label, value, tone, loading }: { label: string; value: number; tone?: string; loading?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-3">
      <dt>{label}</dt>
      <dd>{loading ? "…" : <Money value={value} className={cn("text-lg font-bold", tone)} />}</dd>
    </div>
  );
}

function AttentionGroup({ title, summary, danger, children }: { title: string; summary: ReactNode; danger?: boolean; children: ReactNode }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4", danger && "border-destructive/50")}>
      <h3 className={cn("text-base font-bold", danger && "text-loss")}>{title}</h3>
      <p className="mt-0.5">{summary}</p>
      <ul className="mt-2 divide-y">{children}</ul>
    </section>
  );
}

function CreditLine({ title, filter, danger, children }: { title: string; filter?: "overdue" | "week"; danger?: boolean; children: ReactNode }) {
  return (
    <Link to="/credit" search={filter ? { filter } : {}} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4", danger && "border-destructive/50")}>
      <span><span className={cn("block text-base font-bold", danger && "text-loss")}>{title}</span><span className="mt-0.5 block">{children}</span></span>
      <ChevronRight className="size-5" aria-hidden />
    </Link>
  );
}
