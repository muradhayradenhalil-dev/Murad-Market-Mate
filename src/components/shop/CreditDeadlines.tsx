import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { creditDeadlineReminders } from "@/lib/customer-statements";
import { customerBalances } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { creditSalesQuery, customersQuery, paymentsQuery } from "@/lib/shop-data";
import { Money } from "./Money";

export function CreditDeadlines() {
  const { t } = useI18n();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const reminders = creditDeadlineReminders(customers, customerBalances(customers.map((c) => c.id), sales, payments, customers), todayISO());
  if (!reminders.length) return null;
  return <section className="mt-4 rounded-xl border bg-card p-4" aria-label={t("creditDeadlines")}><h2 className="font-semibold">{t("creditDeadlines")}</h2><ul className="mt-2 space-y-2">{reminders.map((r) => <li key={r.id} className="flex flex-wrap justify-between gap-2 text-sm"><Link to="/credit/$customerId" params={{ customerId: r.id }} className="font-medium underline">{r.name}</Link><span>{t(r.status === "overdue" ? "loan_overdue" : "duePrefix")} · {r.due} · <Money value={r.amount} /></span></li>)}</ul></section>;
}
