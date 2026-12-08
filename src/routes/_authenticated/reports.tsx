import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/shop/AppShell";
import { catKey } from "@/components/shop/ExpenseDialog";
import { Money } from "@/components/shop/Money";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { priceSuggestions, profitAndLoss, revenueForecast, type DatedItem } from "@/lib/finance";
import { addDays, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { expensesRangeQuery, productsQuery, salesRangeQuery, type SaleWithItems } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({ meta: [
    { title: "Profit & loss and forecast — Murad Shop" },
    { name: "description", content: "Revenue, item costs and expenses for any period, a 30-day earnings forecast and price suggestions." },
    { property: "og:title", content: "Profit & loss and forecast — Murad Shop" },
    { property: "og:description", content: "Revenue, item costs and expenses for any period, a 30-day earnings forecast and price suggestions." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ReportsPage,
});

const toItems = (sales: SaleWithItems[]): DatedItem[] => sales.flatMap((s) => s.sale_items.map((i) => ({ ...i, date: s.sale_date })));

function ReportsPage() {
  const { t } = useI18n();
  const today = todayISO();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const sales = useQuery(salesRangeQuery(from, to));
  const expenses = useQuery(expensesRangeQuery(from, to));
  const pl = sales.data && expenses.data ? profitAndLoss(sales.data, expenses.data) : null;
  return <div className="space-y-8">
    <PageHeader title={t("reports")} subtitle={t("reportsSubtitle")} />
    <section className="space-y-4" aria-labelledby="pl-title">
      <h2 id="pl-title" className="text-xl font-bold">{t("profitLoss")}</h2>
      <div className="flex flex-wrap gap-3">
        <div className="space-y-1"><Label htmlFor="pl-from">{t("fromDate")}</Label><Input id="pl-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="pl-to">{t("toDate")}</Label><Input id="pl-to" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
      </div>
      {!pl ? <p className="text-muted-foreground">{sales.isError || expenses.isError ? t("somethingWrong") : t("loading")}</p> : <div className="max-w-xl rounded-xl border bg-card p-4 shadow-soft">
        <dl className="divide-y">
          <Line label={t("revenue")} value={pl.revenue} strong />
          <Line label={t("costOfItems")} value={-pl.cost} />
          <Line label={t("grossProfit")} value={pl.grossProfit} strong />
          {pl.byCategory.map(([c, v]) => <Line key={c} label={t(catKey(c))} value={-v} indent />)}
          <Line label={t("expenses")} value={-pl.expenses} />
          <Line label={pl.netProfit >= 0 ? t("netProfit") : t("netLoss")} value={pl.netProfit} strong tone={pl.netProfit >= 0 ? "profit" : "loss"} />
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">{t("salesCount")}: {pl.salesCount} · {t("netMargin")}: {pl.margin}%</p>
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

function Line({ label, value, strong, indent, tone }: { label: string; value: number; strong?: boolean; indent?: boolean; tone?: "profit" | "loss" }) {
  return <div className={`flex justify-between gap-3 py-2 ${indent ? "pl-4 text-sm text-muted-foreground" : ""} ${strong ? "font-bold" : ""}`}>
    <dt>{label}</dt><dd className={tone === "profit" ? "text-profit" : tone === "loss" ? "text-loss" : ""}><Money value={value} /></dd>
  </div>;
}
