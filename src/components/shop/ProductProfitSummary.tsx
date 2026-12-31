import { TrendingDown } from "lucide-react";
import { type productProfit, productAdvice } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { Money } from "./Money";

export function ProductProfitSummary({ result: r, large = false }: { result: ReturnType<typeof productProfit>; large?: boolean }) {
  const { t } = useI18n();
  return <div className="min-w-0 space-y-1">
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {r.profit < 0 ? <TrendingDown className="size-5 self-center text-loss" aria-hidden /> : null}
      <Money value={r.profit} signed className={large ? "whitespace-normal break-words text-3xl font-bold" : "whitespace-normal break-words text-2xl font-bold"} />
      <span className="text-sm text-muted-foreground">{t("marginShort")} {r.margin == null ? "—" : `${r.margin}%`}</span>
    </div>
    <p className="text-sm leading-relaxed text-muted-foreground">{t("rankBought")}: <Money value={r.cost} /> · {t("rankSold")}: <Money value={r.revenue} /> · {t("profit")}: <Money value={r.profit} signed /></p>
  </div>;
}

export function ProductAdvice({ result }: { result: ReturnType<typeof productProfit> }) {
  const { t } = useI18n();
  const advice = productAdvice(result);
  if (!advice) return null;
  return <div className={`rounded-xl border p-3 ${advice === "rankAdviceLoss" ? "border-loss/40 bg-loss/10 text-loss" : "bg-muted"}`}>
    <p>{t(advice)}</p>
    {advice === "rankAdviceSlow" ? <p className="mt-1 text-sm text-muted-foreground">{t("rankAdviceRule")}</p> : null}
  </div>;
}
