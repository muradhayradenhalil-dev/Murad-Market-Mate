import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AGING_BUCKETS, creditAgeWarnings, creditAgingReport, creditLimitLevel, type AgingBucket } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { allocationsQuery, creditSalesQuery, customersQuery, paymentsQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

/** Older debt gets a stronger colour so the most urgent brackets stand out. */
export const agingTone: Record<AgingBucket, string> = {
  under30: "border-border bg-secondary",
  d30_60: "border-credit bg-credit/25",
  over60: "border-destructive bg-destructive/15",
};

export function AgingBadge({ bucket }: { bucket: AgingBucket }) {
  const { t } = useI18n();
  return <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold", agingTone[bucket])}>{t(`aging_${bucket}`)}</span>;
}

/** Owner's five-day warning before unpaid credit enters the 30–60 day group. */
export function CreditAgeAlerts() {
  const { t } = useI18n();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const { data: allocations = [] } = useQuery(allocationsQuery());
  const today = todayISO();
  const report = useMemo(() => creditAgingReport(customers, sales, payments, today, allocations), [customers, sales, payments, today, allocations]);
  const warnings = creditAgeWarnings(report);
  if (!warnings.length) return null;
  return (
    <section role="alert" aria-label={t("creditAgeWarning")} className="mb-4 rounded-xl border-l-4 border-credit bg-credit/10 p-4">
      <h2 className="font-semibold">{t("creditAgeWarning")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("creditAgeWarningHint")}</p>
      <ul className="mt-3 space-y-2">
        {warnings.map((c) => (
          <li key={c.id} className="grid gap-1 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <Link to="/credit/$customerId" params={{ customerId: c.id }} className="min-w-0 truncate font-medium underline">{c.name}</Link>
            <span className="flex flex-wrap items-center gap-2">
              <span className="num text-xs">{c.days} {t("daysOld")} · {30 - c.days} {t(30 - c.days === 1 ? "dayTo30" : "daysTo30")}</span>
              <AgingBadge bucket={c.worst} />
              <Money value={c.balance} className="font-semibold text-loss" />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Outstanding credit by age, contact priority by age group and balance, and customers close to their limit. */
export function CreditAging() {
  const { t } = useI18n();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const { data: allocations = [] } = useQuery(allocationsQuery());
  const today = todayISO();
  const report = useMemo(() => creditAgingReport(customers, sales, payments, today, allocations), [customers, sales, payments, today, allocations]);
  const [all, setAll] = useState(false);
  const urgent = all ? report.customers : report.customers.slice(0, 8);
  const near = report.customers.filter((c) => creditLimitLevel(c.balance, customers.find((x) => x.id === c.id)?.credit_limit) === "near");
  if (report.total <= 0) return null;
  return (
    <section className="mt-4 rounded-xl border bg-card p-4 shadow-soft" aria-label={t("creditAging")}>
      <h2 className="font-semibold">{t("creditAging")}</h2>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {AGING_BUCKETS.map((b) => (
          <li key={b} className={cn("min-w-0 rounded-lg border p-2 sm:p-3", agingTone[b])}>
            <p className="text-xs font-semibold">{t(`aging_${b}`)}</p>
            <Money value={report.totals[b]} className="mt-1 block font-display text-[13px] font-bold tracking-tight sm:text-lg" />
          </li>
        ))}
      </ul>
      {urgent.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">{t("contactFirst")}</h3>
          <ul className="mt-2 space-y-2">
            {urgent.map((c) => (
              <li key={c.id} className="grid gap-1 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-2">
                <Link to="/credit/$customerId" params={{ customerId: c.id }} className="min-w-0 truncate font-medium underline">{c.name}</Link>
                <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <span className="num text-xs text-muted-foreground">{c.days} {t("daysOld")}</span>
                  <AgingBadge bucket={c.worst} />
                  <Money value={c.balance} className="font-semibold" />
                </span>
              </li>
            ))}
          </ul>
          {report.customers.length > 8 ? <button type="button" className="mt-2 text-sm font-semibold underline" onClick={() => setAll((v) => !v)}>{all ? "−" : `+ ${report.customers.length - 8}`}</button> : null}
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
