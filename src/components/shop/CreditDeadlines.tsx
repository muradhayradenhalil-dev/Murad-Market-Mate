import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MessageCircle, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { messageShopName } from "@/lib/customer-messages";
import { creditDeadlineReminders } from "@/lib/customer-statements";
import { customerBalances } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { reminderMessage, smsLink, whatsappLink } from "@/lib/reminders";
import { creditSalesQuery, customersQuery, paymentsQuery, shopProfileQuery } from "@/lib/shop-data";
import { Money } from "./Money";

/** Deadlines and installments due soon or overdue, each with one-tap WhatsApp/SMS reminders. */
export function CreditDeadlines() {
  const { t } = useI18n();
  const { data: shop } = useQuery(shopProfileQuery());
  const shopAm = messageShopName(shop?.profile);
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: sales = [] } = useQuery(creditSalesQuery());
  const { data: payments = [] } = useQuery(paymentsQuery());
  const balances = customerBalances(customers.map((c) => c.id), sales, payments, customers);
  const reminders = creditDeadlineReminders(customers, balances, todayISO(), payments);
  if (!reminders.length) return null;
  return (
    <section className="mt-4 rounded-xl border bg-card p-4" aria-label={t("creditDeadlines")}>
      <h2 className="font-semibold">{t("creditDeadlines")}</h2>
      <ul className="mt-2 divide-y">
        {reminders.map((r) => {
          const phone = customers.find((c) => c.id === r.id)?.phone;
          const text = r.kind === "installment"
            ? reminderMessage(r.name, balances[r.id]?.balance ?? r.amount, shopAm, r.due, r.amount)
            : reminderMessage(r.name, r.amount, shopAm, r.due);
          return (
            <li key={r.id} className="py-2 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <Link to="/credit/$customerId" params={{ customerId: r.id }} className="font-medium underline">{r.name}</Link>
                <span className={r.status === "overdue" ? "font-semibold text-loss" : undefined}>
                  {r.kind === "installment" ? `${t("installment")} · ` : ""}{t(r.status === "overdue" ? "loan_overdue" : "duePrefix")} · {r.due} · <Money value={r.amount} />
                </span>
              </div>
              {phone ? (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm"><a href={whatsappLink(phone, text)} target="_blank" rel="noreferrer"><MessageCircle /> {t("remindWhatsapp")}</a></Button>
                  <Button asChild variant="outline" size="sm"><a href={smsLink(phone, text)}><MessageSquare /> {t("remindSms")}</a></Button>
                </div>
              ) : <p className="mt-1 text-xs text-muted-foreground">{t("noPhoneSaved")}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
