import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ListOrdered, TrendingDown } from "lucide-react";
import type { ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/shop/AppShell";
import { ProductAdvice, ProductProfitSummary } from "@/components/shop/ProductProfitSummary";
import { Money } from "@/components/shop/Money";
import { PeriodPicker } from "@/components/shop/PeriodPicker";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { periodChange, previousPeriod, productProfit, productProfitTrend, productTrend } from "@/lib/finance";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { periodRange, periodSearch } from "@/lib/product-period";
import { productDailyQuery, productTotalsQuery } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/products/$productId")({
  validateSearch: periodSearch,
  head: () => ({
    meta: [
      { title: "Product profit — Murad Market Mate" },
      { name: "description", content: "How much one product sells, costs and earns in any period." },
      { property: "og:title", content: "Product profit — Murad Market Mate" },
      { property: "og:description", content: "How much one product sells, costs and earns in any period." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProductPage,
});

const card = "rounded-2xl border bg-card p-4 shadow-soft";

function ProductPage() {
  const { t, lang } = useI18n();
  const { productId } = Route.useParams();
  const period = Route.useSearch();
  const navigate = Route.useNavigate();
  const today = todayISO();
  const range = periodRange(period, today);
  const prev = previousPeriod(range.from, range.to);
  const totals = useQuery(productTotalsQuery(range.from, range.to));
  const daily = useQuery(productDailyQuery(productId, prev.from, range.to));
  const product = totals.data?.find((p) => p.product_id === productId);
  const ranking = <Button asChild variant="outline"><Link to="/products" search={period}><ListOrdered /> {t("productRanking")}</Link></Button>;
  const error = totals.error ?? daily.error;

  if (error) return <div><PageHeader title={t("productProfit")} action={ranking} /><p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-destructive">{explainError(error, t)}</p></div>;
  if (!totals.data) return <p className="text-muted-foreground">{t("loading")}</p>;
  if (!product) return <div><PageHeader title={t("productProfit")} action={ranking} /><p className={card}>{t("productNotFound")}</p></div>;

  const r = productProfit(product, range.from, range.to, today);
  const unit = t(`unit_${product.unit}` as DictKey);
  const trend = daily.data ? productTrend(daily.data, range.from, range.to) : null;
  const profitTrend = daily.data ? productProfitTrend(daily.data, range.from, range.to) : null;
  const before = trend?.points.reduce((s, p) => s + p.previous, 0) ?? 0;
  const change = periodChange(r.revenue, before);
  const day = (iso: string) => formatDate(iso, lang, { weekday: undefined });
  const shortDay = (iso: string) => formatDate(iso, lang, { weekday: undefined, year: undefined });

  return (
    <div className="space-y-4">
      <PageHeader title={product.name ?? ""} subtitle={t("productProfit")} action={ranking} />
      <PeriodPicker value={period} range={range} today={today} onChange={(p) => navigate({ to: ".", replace: true, search: p })} />
      <p className="text-sm text-muted-foreground">{day(range.from)} – {day(range.to)}</p>

      {r.loss > 0 ? (
        <div role="status" data-testid="loss-sign" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border-2 border-loss bg-loss/10 p-4 text-loss">
          <TrendingDown className="size-7" aria-hidden />
          <div><p className="text-lg font-bold">{t(r.profit < 0 ? "sellingAtLoss" : "someBelowCost")}</p><p>{t("lossAmount")}: <Money value={-r.loss} className="font-bold" /></p></div>
        </div>
      ) : null}

      <section className={card} aria-label={t("profit")}>
        <p className="mb-2 text-sm font-semibold text-muted-foreground">{t("profit")}</p><ProductProfitSummary result={r} large />
      </section>
      <ProductAdvice result={r} />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="product-numbers">
        <Figure label={t("sales")}><Money value={r.revenue} className="whitespace-normal" /></Figure>
        <Figure label={t("costOfItems")}><Money value={r.cost} className="whitespace-normal" /></Figure>
        <Figure label={t("quantitySold")}>{r.quantity} {unit}</Figure>
        <Figure label={t("averagePerDay")} note={`${r.dailyQuantity} ${unit} · ${t("overDays").replace("{n}", String(r.days))}`}><Money value={r.dailyRevenue} className="whitespace-normal" /></Figure>
      </dl>
      <p className="text-sm text-muted-foreground">{t("savedCostNote")}</p>

      <section className={card} aria-labelledby="speed-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="speed-title" className="text-lg font-bold">{t("speedOfSale")}</h2>
          {r.slow ? <span data-testid="slow-sign" className="rounded-full bg-credit/25 px-3 py-1 text-sm font-semibold">{t("slowProduct")}</span> : null}
        </div>
        <dl className="mt-2 divide-y">
          <Row label={`${t("stockSellsIn")} (${Number(product.stock)} ${unit})`}>{Number(product.stock) <= 0 ? t("outOfStock") : r.stockDays == null ? t("noSalesInPeriod") : r.stockDays === 1 ? t("aboutOneDay") : t("aboutDays").replace("{n}", String(r.stockDays))}</Row>
          <Row label={t("lastSale")}>{product.last_sold_on ? day(product.last_sold_on) : t("neverSold")}</Row>
        </dl>
        {r.slow ? <p className="mt-2 text-sm text-muted-foreground">{t("slowHelp")}</p> : null}
      </section>

      <section className={card} aria-labelledby="profit-trend-title">
        <h2 id="profit-trend-title" className="text-lg font-bold">{t("rankProfitTrend")}</h2>
        {!profitTrend ? <p>{t("loading")}</p> : <>
          <p className="text-sm text-muted-foreground">{t(profitTrend.size === 1 ? "eachDay" : profitTrend.size === 7 ? "eachWeek" : "each30Days")}</p>
          <div className="mt-3 h-40" role="img" aria-label={`${t("rankProfitTrend")}: ${formatMoney(r.profit, lang)}`}>
            <ResponsiveContainer width="100%" height="100%"><LineChart data={profitTrend.points} margin={{ left: -8, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="date" tickFormatter={shortDay} tickLine={false} axisLine={false} fontSize={12} minTickGap={24} />
              <YAxis tickLine={false} axisLine={false} fontSize={12} width={56} />
              <Tooltip labelFormatter={(v: string) => day(v)} formatter={(v: number) => formatMoney(v, lang)} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 14 }} />
              <Line type="monotone" dataKey="current" name={t("profit")} stroke={r.profit < 0 ? "var(--loss)" : "var(--primary)"} strokeWidth={2} dot={profitTrend.points.length === 1} isAnimationActive={false} />
            </LineChart></ResponsiveContainer>
          </div>
        </>}
      </section>
      <section className={card} aria-labelledby="trend-title">
        <h2 id="trend-title" className="text-lg font-bold">{t("salesOverTime")}</h2>
        {!trend ? <p className="text-muted-foreground">{t("loading")}</p> : (
          <>
            <p className="text-sm text-muted-foreground">{t(trend.size === 1 ? "eachDay" : trend.size === 7 ? "eachWeek" : "each30Days")}</p>
            <div className="mt-3 h-52" role="img" aria-label={`${t("sales")}: ${formatMoney(r.revenue, lang)}. ${t("previousPeriodLabel")}: ${formatMoney(before, lang)}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend.points} margin={{ left: -8, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="date" tickFormatter={shortDay} tickLine={false} axisLine={false} fontSize={12} minTickGap={24} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={56} />
                  <Tooltip labelFormatter={(v: string) => day(v)} formatter={(v: number) => formatMoney(v, lang)} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 14 }} />
                  <Line type="monotone" dataKey="previous" name={t("previousPeriodLabel")} stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="4 5" dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="current" name={t("thisPeriod")} stroke="var(--primary)" strokeWidth={3} dot={trend.points.length === 1} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <dl className="mt-3 divide-y">
              <Row label={<><span className="mr-2 inline-block h-1 w-5 rounded bg-primary align-middle" aria-hidden />{t("thisPeriod")}</>}><Money value={r.revenue} /></Row>
              <Row label={<><span className="mr-2 inline-block w-5 border-t-2 border-dashed border-muted-foreground align-middle" aria-hidden />{t("previousPeriodLabel")}</>}><Money value={before} /> · <span className={change == null || change === 0 ? "" : change > 0 ? "text-profit" : "text-loss"}>{change == null ? t("noEarlierFigure") : `${change > 0 ? "+" : ""}${change}%`}</span></Row>
            </dl>
          </>
        )}
      </section>
    </div>
  );
}

function Figure({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border bg-card p-4 shadow-soft">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="num mt-1 break-words text-xl font-bold leading-tight">{children}</dd>
      {note ? <dd className="mt-1 text-sm text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2"><dt className="min-w-0 text-muted-foreground">{label}</dt><dd className="num text-right font-semibold">{children}</dd></div>;
}
