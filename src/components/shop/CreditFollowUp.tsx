import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { isSunday, promisesToFollow, weeklyCreditSummary } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { allocationsQuery, creditSalesQuery, customersQuery, paymentsQuery, promisesQuery } from "@/lib/shop-data";
import { Money } from "./Money";

/** Owner dashboard: promises due today or missed, and the weekly credit summary (opened on Sundays). */
export function CreditFollowUp() {
  const { t, lang } = useI18n();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const { data: allocations = [] } = useQuery(allocationsQuery());
  const { data: promises = [] } = useQuery(promisesQuery());
  const today = todayISO();
  const week = useMemo(() => weeklyCreditSummary(customers, sales, payments, today, allocations), [customers, sales, payments, today, allocations]);
  const follow = useMemo(() => promisesToFollow(promises, payments, today), [promises, payments, today]);
  const name = (id: string) => customers.find((c) => c.id === id)?.name ?? "";
  const promiseList = (title: string, rows: typeof follow.missed, tone: string) =>
    rows.length === 0 ? null : (
      <section role="status" aria-label={title} className={`mt-4 border-l-4 p-3 ${tone}`}>
        <h2 className="text-sm font-semibold">{title}</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.promise.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2">
              <Link to="/credit/$customerId" params={{ customerId: r.promise.customer_id }} className="min-w-0 truncate font-medium underline">
                {name(r.promise.customer_id)}
              </Link>
              <span className="shrink-0 text-right">
                <Money value={Number(r.promise.amount)} className="font-semibold" /> · {formatDate(r.promise.promised_on, lang, { weekday: "short", day: "numeric", month: "short" })}
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <>
      {promiseList(t("promisesDueToday"), follow.dueToday, "border-credit bg-credit/10")}
      {promiseList(t("promisesMissed"), follow.missed, "border-destructive bg-destructive/10")}
      <details open={isSunday(today)} className="mt-4 rounded-xl border bg-card p-4 shadow-soft">
        <summary className="cursor-pointer font-semibold">
          {t("weeklySummary")} · {formatDate(week.from, lang, { weekday: undefined, day: "numeric", month: "short", year: undefined })} – {formatDate(week.to, lang, { weekday: undefined, day: "numeric", month: "short", year: undefined })}
        </summary>
        <p className="mt-3 text-xs font-semibold text-muted-foreground">{t("weekCollected")}</p>
        <Money value={week.collected} className="block font-display text-2xl font-bold text-profit" />
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">{t("weekPayers")}</h3>
            {week.payers.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">{t("weekNoPayments")}</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {week.payers.map((p) => (
                  <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <Link to="/credit/$customerId" params={{ customerId: p.id }} className="min-w-0 truncate underline">{p.name}</Link>
                    <Money value={p.amount} className="font-semibold text-profit" />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold">{t("weekOverdue")}</h3>
            {week.overdue.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">{t("weekNoOverdue")}</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {week.overdue.map((o) => (
                  <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <Link to="/credit/$customerId" params={{ customerId: o.id }} className="min-w-0 truncate underline">{o.name}</Link>
                    <span className="shrink-0"><span className="text-muted-foreground">{o.days} {t("daysOld")} · </span><Money value={o.balance} className="font-semibold text-loss" /></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </details>
    </>
  );
}
