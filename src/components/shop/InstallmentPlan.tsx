import { installmentPlan } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import type { Customer, DebtPayment } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

const statusKey: Record<"overdue" | "due" | "upcoming", DictKey> = { overdue: "loan_overdue", due: "installmentDueToday", upcoming: "installmentUpcoming" };
const freqKey: Record<string, DictKey> = { weekly: "freq_weekly", biweekly: "freq_biweekly", monthly: "freq_monthly" };

/** The customer's remaining installments, recalculated from the current balance and payments. */
export function InstallmentPlan({ customer, balance, payments }: { customer: Customer; balance: number; payments: DebtPayment[] }) {
  const { t, lang } = useI18n();
  const plan = installmentPlan(balance, customer, payments, todayISO());
  if (!plan) return null;
  const shown = plan.rows.slice(0, 6);
  return (
    <section className="mt-4 rounded-xl border bg-card p-3 text-sm" aria-label={t("repaymentPlan")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t("repaymentPlan")}</h3>
        <span className="text-xs text-muted-foreground"><Money value={plan.amount} /> · {t(freqKey[plan.frequency] ?? "freq_weekly")}</span>
      </div>
      {plan.overdue > 0 && <p className="mt-2 font-semibold text-loss">{t("installmentOverdue")}: <Money value={plan.overdue} /></p>}
      <ul className="mt-2 divide-y">
        {shown.map((r) => (
          <li key={r.due} className="flex items-center justify-between gap-2 py-1.5">
            <span>{formatDate(r.due, lang)}</span>
            <span className="flex items-center gap-2">
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", r.status === "overdue" ? "bg-destructive/15 text-loss" : r.status === "due" ? "bg-credit/30" : "bg-secondary")}>{t(statusKey[r.status])}</span>
              <Money value={r.amount} className="font-semibold" />
            </span>
          </li>
        ))}
      </ul>
      {plan.rows.length > shown.length && <p className="mt-1 text-xs text-muted-foreground">+{plan.rows.length - shown.length} {t("moreInstallments")}</p>}
    </section>
  );
}
