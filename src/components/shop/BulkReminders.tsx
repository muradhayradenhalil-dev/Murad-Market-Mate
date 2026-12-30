import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, MessageCircle, MessageSquare, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCreditOverview } from "@/hooks/use-credit-overview";
import { loadReminded, reminderQueue, saveReminded } from "@/lib/bulk-reminders";
import { messageShopName, smsMessage } from "@/lib/customer-messages";
import { explainError } from "@/lib/errors";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { smsLink, whatsappLink } from "@/lib/reminders";
import { shopProfileQuery } from "@/lib/shop-data";
import { Money } from "./Money";

/** Reminds every overdue customer, one tap each: messages leave from the owner's own phone, so each needs its own send. */
export function BulkReminders() {
  const { t } = useI18n();
  const day = todayISO();
  const { rows, loading, error } = useCreditOverview();
  const { data: shop } = useQuery(shopProfileQuery());
  const [done, setDone] = useState(() => loadReminded(day));
  const [channel, setChannel] = useState<"sms" | "whatsapp">("sms");
  const q = reminderQueue(rows, done);
  const next = q.left[0];
  const mark = (ids: string[]) => { setDone(ids); saveReminded(day, ids); };
  function send() {
    if (!next?.customer.phone) return;
    const c = next.customer;
    const text = smsMessage(shop?.profile?.sms_template, { name: c.name, title: c.title, balance: next.balance, shop: messageShopName(shop?.profile) }).text;
    mark([...done, c.id]);
    if (channel === "sms") window.location.href = smsLink(c.phone!, text);
    else window.open(whatsappLink(c.phone!, text), "_blank", "noopener");
  }
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-soft" data-testid="bulk-reminders">
      <h2 className="text-lg font-bold">{t("remindAllTitle")}</h2>
      {error ? <p role="alert" className="mt-2 text-destructive">{explainError(error, t)}</p> : loading || !shop ? <p className="mt-2 text-muted-foreground">{t("loading")}</p> : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{t("remindAllHint")}</p>
          <p className="mt-3 font-semibold">{t("remindAllCount").replace("{n}", String(q.all.length)).replace("{d}", String(q.all.length - q.left.length))}</p>
          {q.noPhone.length ? <p className="mt-1 text-sm">{t("remindAllNoPhone")}: {q.noPhone.map((r) => r.customer.name).join("፣ ")}</p> : null}
          {q.all.length && !next ? <p role="status" className="mt-3 flex items-center gap-2 font-bold text-primary"><CheckCircle2 className="size-5" aria-hidden /> {t("remindAllDone")}</p> : null}
          {next ? (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant={channel === "sms" ? "default" : "outline"} aria-pressed={channel === "sms"} onClick={() => setChannel("sms")}><MessageSquare /> SMS</Button>
                <Button type="button" variant={channel === "whatsapp" ? "default" : "outline"} aria-pressed={channel === "whatsapp"} onClick={() => setChannel("whatsapp")}><MessageCircle /> WhatsApp</Button>
              </div>
              <p className="flex items-baseline justify-between gap-3 rounded-xl bg-muted p-3"><span className="min-w-0 break-words font-semibold">{next.customer.name}</span><Money value={next.balance} className="font-bold text-loss" /></p>
              <Button type="button" variant="hero" size="lg" className="w-full" onClick={send}><Send /> {t("remindAllNext")} ({q.all.length - q.left.length + 1}/{q.all.length})</Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => mark([...done, next.customer.id])}>{t("remindAllSkip")}</Button>
            </div>
          ) : null}
          {done.length ? <Button type="button" variant="outline" className="mt-3" onClick={() => mark([])}>{t("remindAllRestart")}</Button> : null}
        </>
      )}
    </section>
  );
}
