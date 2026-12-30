import { useQuery } from "@tanstack/react-query";
import { BellRing, CheckCircle2, MessageCircle, MessageSquare, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCreditOverview } from "@/hooks/use-credit-overview";
import { loadReminded, reminderQueue, saveReminded, type RemindedToday } from "@/lib/bulk-reminders";
import type { OpenPromise } from "@/lib/credit-collection";
import { messageShopName, smsMessage } from "@/lib/customer-messages";
import { explainError } from "@/lib/errors";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { smsLink, whatsappLink } from "@/lib/reminders";
import { shopProfileQuery, type Customer } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

/** The owner's reminder wording from Settings, filled in for one customer. */
function useReminderText() {
  const { data } = useQuery(shopProfileQuery());
  if (!data) return null;
  return (c: Pick<Customer, "name" | "title">, balance: number) => smsMessage(data.profile?.sms_template, { name: c.name, title: c.title, balance, shop: messageShopName(data.profile) }).text;
}

const preview = "whitespace-pre-wrap rounded-xl border bg-muted p-3 text-base leading-relaxed";

/** One Remind button: shows the message, then WhatsApp or SMS. Rests while a promised date is ahead. */
export function RemindButton({ customer, balance, promise }: { customer: Customer; balance: number; promise: OpenPromise | null }) {
  const { t, lang } = useI18n();
  const text = useReminderText();
  const [open, setOpen] = useState(false);
  if (!customer.phone || balance <= 0 || customer.archived) return null;
  if (promise?.status === "upcoming")
    return <Button type="button" variant="outline" className="h-auto min-h-12 whitespace-normal" disabled><BellRing /> {t("remindPaused").replace("{d}", formatDate(promise.on, lang))}</Button>;
  const message = text?.(customer, balance) ?? "";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button type="button" variant="outline" className="h-12 text-base" disabled={!text}><BellRing /> {t("remind")}</Button></DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("remind")}: {customer.name}</DialogTitle>
          <DialogDescription className="num">{customer.phone}</DialogDescription>
        </DialogHeader>
        <p lang="am" data-testid="remind-preview" className={preview}>{message}</p>
        <div className="grid grid-cols-2 gap-3">
          <Button asChild size="lg" className="h-14 text-base"><a href={whatsappLink(customer.phone, message)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}><MessageCircle /> {t("chWhatsapp")}</a></Button>
          <Button asChild size="lg" variant="outline" className="h-14 text-base"><a href={smsLink(customer.phone, message)} onClick={() => setOpen(false)}><MessageSquare /> {t("chSms")}</a></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Tick the overdue customers, check the message, then send one after another from the owner's own phone. */
export function RemindAllOverdue({ className }: { className?: string }) {
  const { t, lang } = useI18n();
  const day = todayISO();
  const { rows, loading, error } = useCreditOverview();
  const text = useReminderText();
  const [today, setToday] = useState<RemindedToday>(() => loadReminded(day));
  const [open, setOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [last, setLast] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [channel, setChannel] = useState<"sms" | "whatsapp">("sms");
  const update = (v: RemindedToday) => { setToday(v); saveReminded(day, v); };
  const q = reminderQueue(rows, today.ids);
  const picked = q.left.filter((r) => !today.off.includes(r.customer.id));
  const next = picked[0];
  const sending = total > 0;
  const example = q.all.find((r) => r.customer.id === shown) ?? next ?? q.all[0];
  const toggle = (id: string) => update(today.ids.includes(id)
    ? { ids: today.ids.filter((x) => x !== id), off: today.off.filter((x) => x !== id) }
    : { ...today, off: today.off.includes(id) ? today.off.filter((x) => x !== id) : [...today.off, id] });
  function send() {
    const phone = next?.customer.phone;
    if (!next || !phone || !text) return;
    const message = text(next.customer, next.balance);
    update({ ...today, ids: [...today.ids, next.customer.id] });
    setLast(next.customer.id);
    if (channel === "sms") window.location.href = smsLink(phone, message);
    else window.open(whatsappLink(phone, message), "_blank", "noopener");
  }
  const lastRow = q.all.find((r) => r.customer.id === last);
  const channels = (
    <div role="group" aria-label={t("remindVia")} className="grid grid-cols-2 gap-2">
      <Button type="button" variant={channel === "sms" ? "default" : "outline"} aria-pressed={channel === "sms"} onClick={() => setChannel("sms")}><MessageSquare /> {t("chSms")}</Button>
      <Button type="button" variant={channel === "whatsapp" ? "default" : "outline"} aria-pressed={channel === "whatsapp"} onClick={() => setChannel("whatsapp")}><MessageCircle /> {t("chWhatsapp")}</Button>
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setTotal(0); setLast(null); setShown(null); } }}>
      <DialogTrigger asChild>
        <Button type="button" size="lg" variant="outline" className={cn("h-12 text-base", className)} disabled={loading || !!error || q.all.length + q.noPhone.length + q.paused.length === 0}>
          <BellRing /> {t("remindAllButton")}{q.all.length ? ` (${q.all.length})` : ""}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("remindAllTitle")}</DialogTitle>
          <DialogDescription>{t("remindAllHint")}</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="text-destructive">{explainError(error, t)}</p> : sending ? (
          <div className="space-y-3">
            {next && text ? (
              <>
                <p className="flex items-baseline justify-between gap-3 text-lg font-bold"><span className="min-w-0 break-words">{next.customer.name}</span><Money value={next.balance} className="text-loss" /></p>
                <p lang="am" className={preview}>{text(next.customer, next.balance)}</p>
                <Button type="button" variant="hero" size="lg" className="h-14 w-full text-base" onClick={send}><Send /> {t("remindAllNext")} ({Math.min(total, total - picked.length + 1)}/{total})</Button>
                <Button type="button" variant="ghost" className="w-full" onClick={() => update({ ...today, off: [...today.off, next.customer.id] })}>{t("remindAllSkip")}</Button>
              </>
            ) : <p role="status" className="flex items-center gap-2 text-lg font-bold text-primary"><CheckCircle2 className="size-6" aria-hidden /> {t("remindAllFinished")}</p>}
            {lastRow ? <button type="button" className="text-sm font-semibold underline" onClick={() => { update({ ...today, ids: today.ids.filter((x) => x !== last) }); setLast(null); }}>{t("remindNotSent").replace("{n}", lastRow.customer.name)}</button> : null}
          </div>
        ) : (
          <div className="space-y-4">
            {q.all.length ? (
              <>
                <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border" data-testid="remind-list">
                  {q.all.map((r) => {
                    const done = today.ids.includes(r.customer.id);
                    return (
                      <li key={r.customer.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3">
                        <Checkbox className="size-6" aria-label={r.customer.name} checked={!done && !today.off.includes(r.customer.id)} onCheckedChange={() => toggle(r.customer.id)} />
                        <button type="button" className="min-w-0 py-3 text-left" onClick={() => setShown(r.customer.id)}>
                          <span className="block break-words font-semibold">{r.customer.name}</span>
                          <span className="block text-sm text-muted-foreground">{done ? t("remindedToday") : `${r.overdueDays} ${t("daysOverdue")}`}</span>
                        </button>
                        <Money value={r.balance} className="font-bold text-loss" />
                      </li>
                    );
                  })}
                </ul>
                {channels}
                {example && text ? (
                  <div>
                    <p className="mb-1 text-sm font-semibold">{t("messagePreview")}: {example.customer.name}</p>
                    <p lang="am" data-testid="remind-all-preview" className={preview}>{text(example.customer, example.balance)}</p>
                  </div>
                ) : null}
                <Button type="button" variant="hero" size="lg" className="h-14 w-full text-base" disabled={!picked.length || !text} onClick={() => setTotal(picked.length)}><Send /> {t("remindStart")} ({picked.length})</Button>
              </>
            ) : <p>{t("remindNobody")}</p>}
            {q.paused.length ? <p className="text-sm"><strong>{t("remindPausedList")}:</strong> {q.paused.map((r) => `${r.customer.name} (${formatDate(r.promise!.on, lang)})`).join(", ")}</p> : null}
            {q.noPhone.length ? <p className="text-sm"><strong>{t("remindAllNoPhone")} ({q.noPhone.length}):</strong> {q.noPhone.map((r) => r.customer.name).join(", ")}</p> : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
