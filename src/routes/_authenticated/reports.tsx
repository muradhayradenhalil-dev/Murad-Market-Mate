import { useModules } from "@/hooks/use-modules";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Coffee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/shop/AppShell";
import { catName } from "@/components/shop/ExpenseDialog";
import { Money } from "@/components/shop/Money";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cashFlowSummary, periodChange, previousPeriod, priceSuggestions, profitAndLoss, revenueForecast, type DatedItem } from "@/lib/finance";
import { addDays, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { equbEntriesQuery, expensesRangeQuery, loanRepaymentsQuery, loansQuery, paymentsRangeQuery, productsQuery, salesRangeQuery, spreadExpensesQuery, supplierEntriesQuery, type SaleWithItems } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({ meta: [
    { title: "Profit & loss and forecast — Murad Market Mate" },
    { name: "description", content: "Revenue, item costs and expenses for any period, a 30-day earnings forecast and price suggestions." },
    { property: "og:title", content: "Profit & loss and forecast — Murad Market Mate" },
    { property: "og:description", content: "Revenue, item costs and expenses for any period, a 30-day earnings forecast and price suggestions." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ReportsPage,
});

const toItems = (sales: SaleWithItems[]): DatedItem[] => sales.flatMap((s) => s.sale_items.map((i) => ({ ...i, date: s.sale_date })));

function ReportsPage() {
  const modules = useModules();
  const { t } = useI18n();
  const today = todayISO();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const sales = useQuery(salesRangeQuery(from, to));
  const expenses = useQuery(expensesRangeQuery(from, to));
  // Profit counts each day's share of a monthly or yearly cost; cash flow below counts what was really paid.
  const shares = useQuery(spreadExpensesQuery(from, to));
  const pl = sales.data && shares.data ? profitAndLoss(sales.data, shares.data) : null;
  // The same number of days just before the chosen period, for the comparison beside each figure.
  const prev = previousPeriod(from, to);
  const prevSales = useQuery(salesRangeQuery(prev.from, prev.to));
  const prevExpenses = useQuery(spreadExpensesQuery(prev.from, prev.to));
  const before = prevSales.data && prevExpenses.data ? profitAndLoss(prevSales.data, prevExpenses.data) : null;
  const periods = [["period7", 6], ["period30", 29], ["period12m", 364]] as const;
  const debts = useQuery(paymentsRangeQuery(from, to));
  const supplier = useQuery(supplierEntriesQuery());
  const equb = useQuery(equbEntriesQuery());
  const loans = useQuery(loansQuery());
  const repay = useQuery(loanRepaymentsQuery());
  const inRange = (d: string) => d >= from && d <= to;
  const cf = sales.data && expenses.data && debts.data && supplier.data && equb.data && loans.data && repay.data ? cashFlowSummary({
    sales: sales.data, expenses: expenses.data, debtPayments: debts.data,
    supplierEntries: supplier.data.filter((e) => inRange(e.entry_date)),
    equbEntries: equb.data.filter((e) => inRange(e.entry_date)),
    loans: loans.data.filter((l) => !l.needs_check && inRange(l.lent_on)),
    loanRepayments: repay.data.filter((r) => inRange(r.paid_on)),
  }) : null;
  return <div className="space-y-8">
    <PageHeader title={t("reports")} subtitle={t("reportsSubtitle")} action={modules.ventures ? <Button asChild variant="outline"><Link to="/ventures"><Coffee /> {t("ventures")}</Link></Button> : null} />
    <section className="space-y-4" aria-labelledby="pl-title">
      <h2 id="pl-title" className="text-xl font-bold">{t("profitLoss")}</h2>
      <div className="grid max-w-xl grid-cols-3 gap-2" role="group" aria-label={t("profitLoss")}>
        {periods.map(([key, days]) => {
          const active = to === today && from === addDays(today, -days);
          return <Button key={key} type="button" variant={active ? "default" : "outline"} aria-pressed={active} onClick={() => { setFrom(addDays(today, -days)); setTo(today); }}>{t(key)}</Button>;
        })}
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="space-y-1"><Label htmlFor="pl-from">{t("fromDate")}</Label><Input id="pl-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="pl-to">{t("toDate")}</Label><Input id="pl-to" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
      </div>
      {!pl ? <p className="text-muted-foreground">{sales.isError || shares.isError ? t("somethingWrong") : t("loading")}</p> : <div className="max-w-xl rounded-xl border bg-card p-4 shadow-soft">
        <dl className="divide-y">
          <Line label={t("revenue")} value={pl.revenue} strong prev={before?.revenue} />
          <Line label={t("costOfItems")} value={-pl.cost} prev={before ? -before.cost : undefined} goodWhen="down" />
          <Line label={t("grossProfit")} value={pl.grossProfit} strong prev={before?.grossProfit} />
          {pl.byCategory.map(([c, v]) => <Line key={c} label={catName(t, c)} value={-v} indent />)}
          <Line label={t("expenses")} value={-pl.expenses} prev={before ? -before.expenses : undefined} goodWhen="down" />
          <Line label={pl.netProfit >= 0 ? t("netProfit") : t("netLoss")} value={pl.netProfit} strong tone={pl.netProfit >= 0 ? "profit" : "loss"} prev={before?.netProfit} />
        </dl>
        <p className="mt-3 text-xs text-muted-foreground" data-testid="previous-period">{t("previousPeriodLabel")}: {prev.from} → {prev.to}{before ? "" : ` · ${prevSales.isError || prevExpenses.isError ? t("somethingWrong") : t("loading")}`}</p>
        <p className="mt-3 text-sm text-muted-foreground">{t("salesCount")}: {pl.salesCount} · {t("netMargin")}: {pl.margin}%</p>
      </div>}
      {cf && <div className="max-w-xl rounded-xl border bg-card p-4 shadow-soft">
        <h3 className="font-bold">{t("cashFlow")}</h3>
        <p className="text-sm text-muted-foreground">{t("cashFlowHint")}</p>
        <dl className="mt-2 divide-y">
          <Line label={t("moneyIn")} value={cf.moneyIn} strong />
          <Line label={t("cfPaidSales")} value={cf.salesIn} indent />
          <Line label={t("cfDebtCollected")} value={cf.debtIn} indent />
          <Line label={t("cfEqubPayouts")} value={cf.equbIn} indent />
          <Line label={t("cfLoanRepaid")} value={cf.loanIn} indent />
          <Line label={t("moneyOut")} value={-cf.moneyOut} strong />
          <Line label={t("expenses")} value={-cf.expensesOut} indent />
          <Line label={t("cfSupplierPaid")} value={-cf.supplierOut} indent />
          <Line label={t("cfEqubPaid")} value={-cf.equbOut} indent />
          <Line label={t("cfLoansGiven")} value={-cf.loanOut} indent />
          <Line label={t("cfNet")} value={cf.net} strong tone={cf.net >= 0 ? "profit" : "loss"} />
        </dl>
      </div>}
    </section>
    <Forecast today={today} />
  </div>;
}

function Forecast({ today }: { today: string }) {
  const { t } = useI18n();
  const recent = useQuery(salesRangeQuery(addDays(today, -27), today));
  const products = useQuery(productsQuery());
  if (!recent.data || !products.data) return <p className="text-muted-foreground">{recent.isError || products.isError ? t("somethingWrong") : t("loading")}</p>;
  const items = toItems(recent.data);
  const f = revenueForecast(items, today);
  const tips = priceSuggestions(products.data, items, today);
  return <section className="space-y-4" aria-labelledby="fc-title">
    <h2 id="fc-title" className="text-xl font-bold">{t("forecast")}</h2>
    <p className="text-sm text-muted-foreground">{t("forecastHelp")}</p>
    <dl className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-xl border bg-card p-4"><dt className="text-xs text-muted-foreground">{t("forecastRevenue")}</dt><dd className="mt-1 text-xl font-bold"><Money value={f.revenue} /></dd></div>
      <div className="rounded-xl border bg-card p-4"><dt className="text-xs text-muted-foreground">{t("forecastProfit")}</dt><dd className="mt-1 text-xl font-bold"><Money value={f.profit} /></dd></div>
      <div className="rounded-xl border bg-card p-4"><dt className="text-xs text-muted-foreground">{t("salesTrend")}</dt><dd className={f.trendPct == null ? "mt-1 text-xl font-bold" : f.trendPct >= 0 ? "mt-1 text-xl font-bold text-profit" : "mt-1 text-xl font-bold text-loss"}>{f.trendPct == null ? "—" : `${f.trendPct > 0 ? "+" : ""}${f.trendPct}%`}</dd></div>
    </dl>
    <h3 className="text-lg font-bold">{t("priceSuggestions")}</h3>
    {tips.length === 0 ? <p className="text-muted-foreground">{t("noPriceSuggestions")}</p> : <ul className="divide-y rounded-xl border bg-card">
      {tips.map((s) => <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3">
        <div className="min-w-0"><p className="truncate font-semibold">{s.name}</p><p className="text-xs text-muted-foreground">{t(`reason_${s.reason}`)} · {t("soldLast14")}: {s.recentQty} / {s.priorQty}</p></div>
        <p className="text-right"><Money value={s.current} className="text-sm text-muted-foreground line-through" /> <Money value={s.suggested} className="font-bold" /></p>
      </li>)}
    </ul>}
    <p className="text-xs text-muted-foreground">{t("priceSuggestionsNote")}</p>
  </section>;
}

function Line({ label, value, strong, indent, tone, prev, goodWhen = "up" }: { label: string; value: number; strong?: boolean; indent?: boolean; tone?: "profit" | "loss"; prev?: number | undefined; goodWhen?: "up" | "down" }) {
  const { t } = useI18n();
  // Costs are shown as negative numbers, so compare their sizes: a bigger cost is a rise.
  const pct = prev === undefined ? null : periodChange(goodWhen === "down" ? Math.abs(value) : value, goodWhen === "down" ? Math.abs(prev) : prev);
  const good = pct == null || pct === 0 ? null : (pct > 0) === (goodWhen === "up");
  return <div className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 ${indent ? "pl-4 text-sm text-muted-foreground" : ""} ${strong ? "font-bold" : ""}`}>
    <dt className="min-w-0">{label}</dt>
    <dd className="text-right">
      <span className={tone === "profit" ? "text-profit" : tone === "loss" ? "text-loss" : ""}><Money value={value} /></span>
      {prev !== undefined && <span className="block text-xs font-normal text-muted-foreground">
        <Money value={prev} /> · <span className={good == null ? "" : good ? "font-semibold text-profit" : "font-semibold text-loss"}>{pct == null ? t("noEarlierFigure") : `${pct > 0 ? "+" : ""}${pct}%`}</span>
      </span>}
    </dd>
  </div>;
}
