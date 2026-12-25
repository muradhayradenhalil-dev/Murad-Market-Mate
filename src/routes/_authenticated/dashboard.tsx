import { CreditDeadlines } from "@/components/shop/CreditDeadlines";
import { CreditAgeAlerts, CreditAging } from "@/components/shop/CreditAging";
import { CreditFollowUp } from "@/components/shop/CreditFollowUp";
import { DashboardCustomize, useHiddenSections } from "@/components/shop/DashboardCustomize";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Boxes, HandCoins, PiggyBank, Plus, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/shop/AppShell";
import { DateNav } from "@/components/shop/DateNav";
import { methodBg, methodIcon, methodLabelKey } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { NewSaleDialog } from "@/components/shop/NewSaleDialog";
import { SaleCard } from "@/components/shop/SaleCard";
import { StatCard } from "@/components/shop/StatCard";
import { ProfitDetails } from "@/components/shop/ProfitDetails";
import { Button } from "@/components/ui/button";
import { customerBalances, highestBalances, PAYMENT_METHODS, shopOverview, summarize } from "@/lib/finance";
import { OwnerOverview } from "@/components/shop/OwnerOverview";
import { addDays, formatDate, formatMoney, todayISO } from "@/lib/format";
import { RecurringPayments } from "@/components/shop/RecurringPayments";
import { PushAlertsButton } from "@/components/shop/PushAlertsButton";
import { useI18n } from "@/lib/i18n";
import {
  creditSalesQuery,
  equbEntriesQuery,
  stockOverviewQuery,
  customersQuery,
  expensesRangeQuery,
  paymentsQuery,
  paymentsRangeQuery,
  salesRangeQuery,
} from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Murad Shop" },
      { name: "description", content: "Today's revenue, net profit and sales by payment method." },
      { property: "og:title", content: "Dashboard — Murad Shop" },
      { property: "og:description", content: "Today's revenue, net profit and sales by payment method." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { t, lang } = useI18n();
  const { role, permissions } = Route.useRouteContext();
  const hidden = useHiddenSections();
  const show = (id: string) => !hidden.has(id);
  const [day, setDay] = useState(todayISO());
  const [saleOpen, setSaleOpen] = useState(false);
  const [profitMode, setProfitMode] = useState<"gross" | "net" | null>(null);
  const from = addDays(day, -6);

  const sales = useQuery(salesRangeQuery(from, day));
  const expenses = useQuery(expensesRangeQuery(from, day));
  const payments = useQuery(paymentsRangeQuery(from, day));
  const customers = useQuery(customersQuery());
  const creditSales = useQuery(creditSalesQuery());
  const allPayments = useQuery(paymentsQuery());
  const stockList = useQuery(stockOverviewQuery());
  const equbList = useQuery(equbEntriesQuery());
  const overview = useMemo(() => shopOverview(stockList.data ?? [], equbList.data ?? []), [stockList.data, equbList.data]);

  const loading = sales.isLoading || expenses.isLoading || payments.isLoading;

  const daySales = useMemo(() => (sales.data ?? []).filter((s) => s.sale_date === day), [sales.data, day]);
  const summary = useMemo(
    () =>
      summarize(
        daySales,
        (expenses.data ?? []).filter((e) => e.expense_date === day),
        (payments.data ?? []).filter((p) => p.paid_on === day),
      ),
    [daySales, expenses.data, payments.data, day],
  );

  const creditLoading = customers.isLoading || creditSales.isLoading || allPayments.isLoading;
  const debtors = useMemo(() => {
    // Partly loaded records would show wrong balances for a moment.
    if (creditLoading) return [];
    const ids = (customers.data ?? []).map((c) => c.id);
    const b = customerBalances(ids, creditSales.data ?? [], allPayments.data ?? [], customers.data ?? []);
    return highestBalances(customers.data ?? [], b);
  }, [customers.data, creditSales.data, allPayments.data, creditLoading]);
  const outstanding = useMemo(() => debtors.reduce((s, c) => s + c.balance, 0), [debtors]);

  const chart = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(from, i);
      const s = summarize(
        (sales.data ?? []).filter((x) => x.sale_date === d),
        (expenses.data ?? []).filter((x) => x.expense_date === d),
        [],
      );
      return {
        day: formatDate(d, lang, { weekday: "short", day: undefined, month: undefined, year: undefined }),
        revenue: s.revenue,
        profit: s.netProfit,
      };
    });
  }, [from, sales.data, expenses.data, lang]);

  const maxMethod = Math.max(1, ...PAYMENT_METHODS.map((m) => summary.byMethod[m]));

  return (
    <div>
      <PageHeader
        title={t("dashboard")}
        action={
          <Button variant="hero" size="lg" onClick={() => setSaleOpen(true)}>
            <Plus /> {t("newSale")}
          </Button>
        }
      />
      {role === "owner" ? <CreditAgeAlerts /> : null}
      <div className="mb-5 max-w-md">
        <DateNav value={day} onChange={setDay} />
      </div>

      {role === "owner" ? (
        <OwnerOverview
          loading={loading}
          revenue={summary.revenue}
          grossProfit={summary.grossProfit}
          salesCount={summary.salesCount}
          byMethod={summary.byMethod}
          outstanding={outstanding}
          debtors={debtors}
          creditLoading={creditLoading}
          onProfitClick={() => setProfitMode("gross")}
        />
      ) : null}
      {role === "owner" ? <DashboardCustomize /> : null}
      <PushAlertsButton />
      <RecurringPayments />
      {show("creditDeadlines") && <CreditDeadlines />}
      {role === "owner" ? <CreditFollowUp /> : null}
      {show("creditAging") && <CreditAging />}
      {permissions.see_profit && show("cashFlow") && <><h2 className="mb-3 mt-4 text-lg font-bold">{t("cashFlowSummary")}</h2>
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl surface-hero p-5 lg:col-span-2">
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-sm font-semibold opacity-80">{t("totalRevenue")}</p>
              <p className="mt-1 font-display text-4xl font-bold num">{loading ? "…" : formatMoney(summary.revenue, lang)}</p>
              <p className="mt-1 text-xs opacity-75">
                {summary.salesCount} {t("salesCount")}
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold opacity-80">{t("netProfit")}</p>
              <button type="button" disabled={loading} onClick={() => permissions.see_profit && setProfitMode("net")} aria-label={t("netProfitDetails")}
                className={cn(
                  "mt-1 rounded-md text-left font-display text-4xl font-bold num focus-visible:outline-2 focus-visible:outline-ring",
                  permissions.see_profit && "cursor-pointer underline decoration-dotted underline-offset-4",
                  summary.netProfit < 0 && "text-accent",
                )}
              >
                {loading ? "…" : formatMoney(summary.netProfit, lang)}
              </button>
              <p className="mt-1 text-xs opacity-75">{t("profitHint")}</p>
            </div>
          </div>
          <div className="tibeb absolute inset-x-0 bottom-0 opacity-90" aria-hidden />
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <StatCard label={t("grossProfit")} value={summary.grossProfit} icon={TrendingUp} signed disabled={loading} {...(permissions.see_profit ? { onClick: () => setProfitMode("gross") } : {})} />
          <StatCard label={t("expenses")} value={summary.expenses} icon={ReceiptText} />
        </div>
      </section></>}

      {show("debt") && <section className="mt-4 grid grid-cols-2 gap-3">
        <StatCard label={t("debtCollected")} value={summary.debtCollected} icon={HandCoins} />
        <StatCard label={t("outstandingDebt")} value={outstanding} icon={Wallet} tone="warn" />
      </section>}

      {show("stock") && <section className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("stockValue")} value={overview.stockValue} icon={Boxes} />
        <div className={cn("rounded-xl border bg-card p-4 shadow-soft", overview.low + overview.out > 0 && "border-credit/50 bg-credit/10")}>
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <AlertTriangle className="size-4" aria-hidden />
            {t("lowStock")} / {t("outOfStock")}
          </div>
          <p className="num mt-2 font-display text-xl font-bold">{overview.low} / {overview.out}</p>
        </div>
        <StatCard label={`${t("equb")} · ${t("equbPaid")}`} value={overview.equbPaid} icon={PiggyBank} />
        <StatCard label={`${t("equb")} · ${t("equbReceived")}`} value={overview.equbReceived} icon={PiggyBank} />
      </section>}

      {show("charts") && <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-bold">{t("byPaymentMethod")}</h2>
          <ul className="mt-4 space-y-3">
            {PAYMENT_METHODS.map((m) => {
              const Icon = methodIcon[m];
              const v = summary.byMethod[m];
              return (
                <li key={m}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className={cn("flex size-7 items-center justify-center rounded-lg text-on-method", methodBg[m])}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      {t(methodLabelKey[m])}
                    </span>
                    <Money value={v} className="font-semibold" />
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", methodBg[m])}
                      style={{ width: `${(v / maxMethod) * 100}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-bold">{t("last7Days")}</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ left: -16, right: 4, top: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} width={56} />
                <Tooltip
                  formatter={(v: number) => formatMoney(v, lang)}
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  cursor={{ fill: "var(--muted)" }}
                />
                <Bar dataKey="revenue" name={t("revenue")} fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit" name={t("netProfit")} fill="var(--chart-2)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-1" />{t("revenue")}</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-2" />{t("netProfit")}</span>
          </div>
        </div>
      </section>}

      {show("daySales") && <section className="mt-6">
        <h2 className="mb-3 text-lg font-bold">{t("daySales")}</h2>
        {daySales.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
            {loading ? t("loading") : t("noSales")}
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {daySales.slice(0, 6).map((s) => (
              <SaleCard key={s.id} sale={s} />
            ))}
          </div>
        )}
      </section>}

      <NewSaleDialog open={saleOpen} onOpenChange={setSaleOpen} defaultDate={day} />
      {permissions.see_profit && <ProfitDetails mode={profitMode} onClose={() => setProfitMode(null)} day={day} sales={daySales} expenses={(expenses.data ?? []).filter((e) => e.expense_date === day)} total={profitMode === "net" ? summary.netProfit : summary.grossProfit} />}
    </div>
  );
}
