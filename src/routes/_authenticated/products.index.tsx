import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, TrendingDown } from "lucide-react";
import { PageHeader } from "@/components/shop/AppShell";
import { HistoricalProductLinks } from "@/components/shop/HistoricalProductLinks";
import { ProductProfitSummary } from "@/components/shop/ProductProfitSummary";
import { Money } from "@/components/shop/Money";
import { PeriodPicker } from "@/components/shop/PeriodPicker";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { PRODUCT_RANKS, productProfit, productRankingSummary, rankProducts, type ProductRank } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { periodRange, periodSearch, type PeriodSearch } from "@/lib/product-period";
import { productTotalsQuery } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/products/")({
  validateSearch: (search: Record<string, unknown>): PeriodSearch & { rank?: ProductRank } => {
    const rank = PRODUCT_RANKS.find((r) => r === search["rank"]);
    return { ...periodSearch(search), ...(rank ? { rank } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Products ranking — Murad Market Mate" },
      { name: "description", content: "All products sorted by the profit they bring, with losses and unsold products." },
      { property: "og:title", content: "Products ranking — Murad Market Mate" },
      { property: "og:description", content: "All products sorted by the profit they bring, with losses and unsold products." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RankingPage,
});

function RankingPage() {
  const { t } = useI18n();
  const { rank = "most", ...period } = Route.useSearch();
  const navigate = Route.useNavigate();
  const today = todayISO();
  const range = periodRange(period, today);
  const { data, error, isPending } = useQuery(productTotalsQuery(range.from, range.to));
  const products = (data ?? []).flatMap((p) => (p.product_id ? [{ ...p, id: p.product_id, result: productProfit(p, range.from, range.to, today) }] : []));
  const unlinked = data?.find((p) => !p.product_id && p.line_count > 0);
  const list = rankProducts(products, rank);
  const summary = productRankingSummary(products);

  return (
    <div className="space-y-4">
      <PageHeader title={t("productRanking")} subtitle={t("productRankingSub")} action={<Button asChild variant="outline"><Link to="/inventory"><ChevronLeft /> {t("inventory")}</Link></Button>} />
      <PeriodPicker value={period} range={range} today={today} onChange={(p) => navigate({ to: ".", replace: true, search: { ...p, ...(rank === "most" ? {} : { rank }) } })} />
      {!error && !isPending ? <section aria-label={t("rankSummary")} className="rounded-2xl border bg-card p-4 shadow-soft" data-testid="ranking-summary">
        <p className="text-sm text-muted-foreground">{t("rankSummary")} · {range.from} – {range.to}</p>
        <p className="mt-2 text-sm font-semibold">{t("profit")}</p><Money value={summary.profit} signed className="whitespace-normal break-words text-3xl font-bold" />
        <dl className="mt-3 space-y-3 text-sm">
          <div><dt className="text-muted-foreground">{t("rankBest")}</dt><dd className="break-words font-semibold">{summary.best ? <>{summary.best.name} · <Money value={summary.best.result.profit} signed /></> : "—"}</dd></div>
          <div><dt className="text-muted-foreground">{t("rankLossProducts")}</dt><dd className={summary.lossCount ? "font-semibold text-loss" : "font-semibold"}>{summary.lossCount} · <Money value={-summary.loss} /></dd></div>
          <div><dt className="text-muted-foreground">{t("rankNotSold")}</dt><dd className="font-semibold">{summary.notSold}</dd></div>
        </dl>
      </section> : null}
      {unlinked && !error && !isPending ? <div className="space-y-3 rounded-xl border bg-muted p-3 text-sm" data-testid="unlinked-sales"><p>{t("rankUnlinked").replace("{n}", String(unlinked.line_count))} <Money value={Number(unlinked.revenue)} className="font-semibold" /></p><HistoricalProductLinks from={range.from} to={range.to} /></div> : null}
      <div role="group" aria-label={t("productRanking")} className="flex flex-wrap gap-2">
        {PRODUCT_RANKS.map((r) => (
          <Button key={r} asChild size="sm" variant={rank === r ? "default" : "outline"}>
            <Link to="/products" replace search={{ ...period, ...(r === "most" ? {} : { rank: r }) }} aria-current={rank === r ? "true" : undefined}>{t(`rank_${r}`)}</Link>
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-destructive">{explainError(error, t)}</p>
      ) : isPending ? (
        <p className="text-muted-foreground">{t("loading")}</p>
      ) : list.length === 0 ? (
        <p className="rounded-2xl border bg-card p-6 text-center text-muted-foreground shadow-soft">{t("rankEmpty")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{list.length} {t("products")}</p>
          <ol className="divide-y rounded-2xl border bg-card shadow-soft" data-testid="product-ranking">
            {list.map(({ id, name, result: r }, i) => (
              <li key={id}>
                <Link to="/products/$productId" params={{ productId: id }} search={period} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-2 p-3 active:bg-muted">
                  <span className="num mt-1 text-sm text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 space-y-2">
                    <span className="block break-words font-semibold">{name}</span>
                    <ProductProfitSummary result={r} />
                    {r.loss > 0 ? <span className="flex flex-wrap items-center gap-1 text-sm font-semibold text-loss"><TrendingDown className="size-4 shrink-0" aria-hidden />{t("lossAmount")}: <Money value={-r.loss} /></span> : null}
                    {!r.sold ? <span className="text-sm text-muted-foreground">{t("noSalesShort")}</span> : r.slow ? <span className="inline-block rounded-full bg-credit/25 px-2 text-sm font-semibold">{t("slowProduct")}</span> : null}
                  </div>
                  <ChevronRight className="mt-1 size-5 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
