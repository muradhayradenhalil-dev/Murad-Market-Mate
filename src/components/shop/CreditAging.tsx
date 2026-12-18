import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { AGING_BUCKETS, creditAgingReport, creditLimitLevel, type AgingBucket } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { creditSalesQuery, customersQuery, paymentsQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

/** Older debt gets a stronger colour so the most urgent brackets stand out. */
export const agingTone: Record<AgingBucket, string> = {
  d0_30: "border-border bg-secondary",
  d31_60: "border-credit/50 bg-credit/15",
  d61_90: "border-credit bg-credit/35",
  d90_plus: "border-destructive bg-destructive/15",
};

export function AgingBadge({ bucket }: { bucket: AgingBucket }) {
  const { t } = useI18n();
  return <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold", agingTone[bucket])}>{t(`aging_${bucket}`)}</span>;
}

/** Outstanding credit by age, the oldest debtors, and customers close to their limit. */
export function CreditAging() {
  const { t } = useI18n();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const report = useMemo(() => creditAgingReport(customers, sales, payments, todayISO()), [customers, sales, payments]);
  const urgent = report.customers.filter((c) => c.worst !== "d0_30").slice(0, 5);
  const near = report.customers.filter((c) => creditLimitLevel(c.balance, customers.find((x) => x.id === c.id)?.credit_limit) === "near");
  if (report.total <= 0) return null;
  return (
    <section className="mt-4 rounded-xl border bg-card p-4 shadow-soft" aria-label={t("creditAging")}>
      <h2 className="font-semibold">{t("creditAging")}</h2>
      <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {AGING_BUCKETS.map((b) => (
          <li key={b} className={cn("rounded-lg border p-3", agingTone[b])}>
            <p className="text-xs font-semibold">{t(`aging_${b}`)}</p>
            <Money value={report.totals[b]} className="mt-1 block font-display text-lg font-bold" />
          </li>
        ))}
      </ul>
      {urgent.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">{t("agingOldest")}</h3>
          <ul className="mt-2 space-y-2">
            {urgent.map((c) => (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm">
                <Link to="/credit/$customerId" params={{ customerId: c.id }} className="min-w-0 truncate font-medium underline">{c.name}</Link>
                <span className="flex shrink-0 items-center gap-2"><AgingBadge bucket={c.worst} /><Money value={c.balance} className="font-semibold" /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {near.length > 0 && (
        <div className="mt-4 border-l-4 border-credit bg-credit/10 p-3" role="status">
          <h3 className="text-sm font-semibold">{t("nearLimit")}</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {near.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2">
                <Link to="/credit/$customerId" params={{ customerId: c.id }} className="font-medium underline">{c.name}</Link>
                <span><Money value={c.balance} /> / <Money value={Number(customers.find((x) => x.id === c.id)?.credit_limit ?? 0)} /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
