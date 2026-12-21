import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { methodBg, methodIcon, methodLabelKey } from "./MethodBadge";
import { Money } from "./Money";

const FIRST = 10;

/** Owner-only top of the dashboard: the day's sales and gross profit, the payment split and who owes most. */
export function OwnerOverview({
  loading,
  revenue,
  grossProfit,
  salesCount,
  byMethod,
  outstanding,
  debtors,
  creditLoading,
  onProfitClick,
}: {
  creditLoading: boolean;
  onProfitClick: () => void;
  loading: boolean;
  revenue: number;
  grossProfit: number;
  salesCount: number;
  byMethod: Record<PaymentMethod, number>;
  outstanding: number;
  debtors: { id: string; name: string; balance: number }[];
}) {
  const { t, lang } = useI18n();
  const [all, setAll] = useState(false);
  const shown = all ? debtors : debtors.slice(0, FIRST);
  return (
    <section className="mb-5 space-y-3" aria-label={t("ownerOverview")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{t("ownerOverview")}</h2>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          {t("ownerOnly")}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0 rounded-2xl border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">{t("salesThisDay")}</p>
          <p className="num mt-1 font-display text-2xl font-bold" data-testid="owner-sales">
            {loading ? "…" : formatMoney(revenue, lang)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {salesCount} {t("salesCount")}
          </p>
        </div>
        <div className="min-w-0 rounded-2xl border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">{t("grossProfit")}</p>
          <button type="button" disabled={loading} onClick={onProfitClick} aria-label={t("grossProfitDetails")}
            className={cn("num mt-1 cursor-pointer rounded-md text-left font-display text-2xl font-bold underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring", grossProfit < 0 ? "text-loss" : "text-profit")}
            data-testid="owner-profit"
          >
            {loading ? "…" : formatMoney(grossProfit, lang)}
          </button>
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PAYMENT_METHODS.map((m) => {
          const Icon = methodIcon[m];
          return (
            <li key={m} className="flex min-w-0 items-center gap-2 rounded-xl border bg-card p-3">
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg text-on-method", methodBg[m])}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">{t(methodLabelKey[m])}</span>
                <Money value={byMethod[m]} className="text-sm font-bold" />
              </span>
            </li>
          );
        })}
      </ul>

      <div className="rounded-2xl border bg-card p-4 shadow-soft">
        <p className="text-sm font-semibold text-muted-foreground">{t("totalOutstandingCredit")}</p>
        <p className="num mt-1 font-display text-4xl font-bold text-loss" data-testid="owner-outstanding">
          {creditLoading ? "…" : formatMoney(outstanding, lang)}
        </p>
        <h3 className="mt-4 text-sm font-bold">{t("highestBalances")}</h3>
        {creditLoading ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("loading")}</p>
        ) : debtors.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("noOutstandingCredit")}</p>
        ) : (
          <ol className="mt-2 divide-y" data-testid="owner-debtors">
            {shown.map((c, i) => (
              <li key={c.id}>
                <Link
                  to="/credit/$customerId"
                  params={{ customerId: c.id }}
                  className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-center gap-2 py-3 text-base"
                >
                  <span className="num text-xs text-muted-foreground">{i + 1}</span>
                  <span className="truncate font-semibold">{c.name}</span>
                  <Money value={c.balance} className="font-bold text-loss" />
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        )}
        {!all && debtors.length > FIRST ? (
          <Button variant="outline" className="mt-2 w-full" onClick={() => setAll(true)}>
            {t("showAllCustomers").replace("{n}", String(debtors.length))}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
