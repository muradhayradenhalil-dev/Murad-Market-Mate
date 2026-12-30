import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OpenPromise } from "@/lib/credit-collection";
import { explainError } from "@/lib/errors";
import { creditLimitCheck, creditLimitLevel, reliabilityReason, type Reliability } from "@/lib/finance";
import { addDays, formatDate, todayISO } from "@/lib/format";
import { useI18n, type Lang } from "@/lib/i18n";
import { addPromise } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";
import { ReliabilityBadge } from "./ReliabilityBadge";

const chip = "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold";
export const shortDay = (iso: string, lang: Lang) => formatDate(iso, lang, { weekday: undefined, day: "numeric", month: "short", year: undefined });

/** Amber up to 30 days late, red after that. */
export function OverdueChip({ days }: { days: number }) {
  const { t } = useI18n();
  return <span data-testid="overdue-days" className={cn(chip, days > 30 ? "bg-destructive text-destructive-foreground" : "bg-credit/40 text-foreground")}>{days === 0 ? t("overdueToday") : `${days} ${t(days === 1 ? "dayOverdue" : "daysOverdue")}`}</span>;
}

export function PromiseChip({ promise }: { promise: OpenPromise }) {
  const { t, lang } = useI18n();
  const missed = promise.status === "missed";
  return <span data-testid="promise-chip" className={cn(chip, "border", missed ? "border-destructive text-loss" : "border-primary text-primary")}><CalendarClock className="size-4 shrink-0" aria-hidden /> {t(missed ? "promiseBroken" : "promisedFor")} {promise.status === "dueToday" ? t("today") : shortDay(promise.on, lang)}</span>;
}

/** The label with the one fact behind it. */
export function ReliabilityLine({ reliability }: { reliability: Reliability }) {
  const { t } = useI18n();
  const why = reliabilityReason(reliability);
  return <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"><ReliabilityBadge tag={reliability.tag} /> <span>{t(why.key).replace("{n}", String(why.n))}</span></p>;
}

export function LimitBar({ balance, limit }: { balance: number; limit: number | null }) {
  const { t } = useI18n();
  const check = creditLimitCheck(balance, limit);
  if (!check.hasLimit) return <p className="text-sm text-muted-foreground">{t("noLimitSet")}</p>;
  const level = creditLimitLevel(balance, limit);
  const pct = Math.min(100, Math.max(0, Math.round((balance / Number(limit)) * 100)));
  return (
    <div data-testid="limit-bar">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm font-semibold">
        <span>{t("limitLabel")}: <Money value={Number(limit)} /></span>
        <span className={cn(level === "over" && "text-loss")}>{level === "over" ? t("overLimit") : <>{t("remainingCredit")}: <Money value={check.remaining} /></>}</span>
      </div>
      <div role="progressbar" aria-label={t("limitLabel")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-1.5 h-3 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", level === "ok" ? "bg-primary" : level === "near" ? "bg-credit" : "bg-destructive")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Saves the day a customer said they will pay; a new date replaces the earlier one. */
export function PromiseButton({ customerId, balance }: { customerId: string; balance: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const today = todayISO();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      if (!(Number(amount) > 0)) throw new Error(t("amountRequired"));
      await addPromise({ customer_id: customerId, amount: Number(amount), promised_on: date, made_on: today, note: null });
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["payment_promises"] }); toast.success(t("promiseSaved")); setOpen(false); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <>
      <Button type="button" variant="outline" className="h-12 text-base" onClick={() => { setDate(addDays(today, 3)); setAmount(String(balance)); setOpen(true); }}><CalendarClock /> {t("promiseDate")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("promiseQuestion")}</DialogTitle><DialogDescription>{t("promisePauseHint")}</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="flex flex-wrap gap-2">
              {([[1, "tomorrow"], [3, "in3days"], [7, "in7days"], [14, "in14days"]] as const).map(([n, key]) => (
                <Button key={n} type="button" size="sm" variant={date === addDays(today, n) ? "default" : "outline"} aria-pressed={date === addDays(today, n)} onClick={() => setDate(addDays(today, n))}>{t(key)}</Button>
              ))}
            </div>
            <div className="space-y-1.5"><Label htmlFor="pay-promise-date">{t("promiseDate")}</Label><Input id="pay-promise-date" type="date" min={today} required value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="pay-promise-amount">{t("promiseAmount")}</Label><Input id="pay-promise-amount" type="number" inputMode="decimal" min="0.01" step="0.01" required className="num" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <Button type="submit" variant="hero" size="lg" className="w-full" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
