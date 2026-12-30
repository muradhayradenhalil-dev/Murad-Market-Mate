import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, LockKeyhole, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { DateNav } from "@/components/shop/DateNav";
import { methodLabelKey } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { explainError } from "@/lib/errors";
import { closingResult, dayCash, PAYMENT_METHODS, previousClosing, roundTo, summarize, type DayCashLine } from "@/lib/finance";
import { addDays, formatDate, formatMoney, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { dayCashQuery, dayClosingsQuery, reopenDayClosing, saveDayClosing, type DayClosing } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/closing")({
  validateSearch: (search: Record<string, unknown>): { day?: string } => {
    const day = search["day"];
    return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && day <= todayISO() ? { day } : {};
  },
  head: () => ({
    meta: [
      { title: "End-of-day closing — Murad Market Mate" },
      { name: "description", content: "Count the cash drawer and compare it with the day's records." },
      { property: "og:title", content: "End-of-day closing — Murad Market Mate" },
      { property: "og:description", content: "Count the cash drawer and compare it with the day's records." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ClosingPage,
});

const card = "rounded-3xl border bg-card p-5 shadow-soft";

function ClosingPage() {
  const { t } = useI18n();
  const { role } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const day = Route.useSearch().day ?? todayISO();
  const records = useQuery(dayCashQuery(day));
  const closings = useQuery(dayClosingsQuery());
  const error = records.error ?? closings.error;
  const active = closings.data?.find((c) => c.closing_date === day && !c.reopened_at);
  const cash = useMemo(() => (records.data ? dayCash(records.data) : null), [records.data]);
  const totals = useMemo(() => summarize(records.data?.sales ?? [], [], []), [records.data]);

  return (
    <div className="mx-auto max-w-3xl space-y-5 text-base">
      <PageHeader title={t("dayClosingTitle")} subtitle={t("dayClosingSub")} />
      <DateNav value={day} onChange={(d) => navigate({ to: ".", search: d === todayISO() ? {} : { day: d } })} />
      {error ? (
        <p role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-destructive">{explainError(error, t)}</p>
      ) : !cash || !closings.data ? (
        <p className="text-muted-foreground">{t("loading")}</p>
      ) : (
        <>
          <section className={card}>
            <h2 className="text-lg font-bold">{t("closingSales")}</h2>
            <dl className="mt-2 divide-y">
              {PAYMENT_METHODS.map((m) => <Line key={m} label={t(methodLabelKey[m])} value={totals.byMethod[m]} />)}
              <Line label={t("total")} value={totals.revenue} strong />
            </dl>
          </section>
          {active ? (
            <Closed c={active} now={roundTo(active.opening_cash + cash.cashIn - cash.cashOut, 2)} owner={role === "owner"} />
          ) : (
            <CloseForm key={day} day={day} cash={cash} previous={previousClosing(closings.data, day)} />
          )}
          <Past rows={closings.data} onOpen={(d) => navigate({ to: ".", search: d === todayISO() ? {} : { day: d } })} />
        </>
      )}
    </div>
  );
}

function Line({ label, value, strong, minus }: { label: string; value: number; strong?: boolean; minus?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2.5">
      <dt className={cn(strong && "font-bold")}>{label}</dt>
      <dd>{minus && value > 0 ? "−" : ""}<Money value={value} className={cn("font-semibold", strong && "text-xl font-extrabold")} /></dd>
    </div>
  );
}

const TONES = { short: "border-destructive/50 bg-destructive/10 text-destructive", over: "border-credit bg-credit/20", exact: "border-primary/40 bg-primary/10 text-primary" };
function Difference({ value }: { value: number }) {
  const { t, lang } = useI18n();
  const kind = value < 0 ? "short" : value > 0 ? "over" : "exact";
  const Icon = kind === "exact" ? CheckCircle2 : AlertTriangle;
  return (
    <p role="status" data-testid="closing-difference" className={cn("flex items-center gap-3 rounded-2xl border p-4 text-lg font-bold", TONES[kind])}>
      <Icon className="size-6 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{t(kind === "short" ? "closingShort" : kind === "over" ? "closingOver" : "closingExact")}</span>
      {value !== 0 ? <span className="num">{formatMoney(Math.abs(value), lang)}</span> : null}
    </p>
  );
}

function CloseForm({ day, cash, previous }: { day: string; cash: ReturnType<typeof dayCash>; previous: DayClosing | null }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const start = previous ? String(previous.left_cash ?? 0) : "";
  const [opening, setOpening] = useState(start);
  const [touched, setTouched] = useState(false);
  const [counted, setCounted] = useState("");
  const [taken, setTaken] = useState("");
  const [note, setNote] = useState("");
  // The starting cash follows the last closing until it is typed over.
  useEffect(() => { if (!touched) setOpening(start); }, [start, touched]);
  const amount = (v: string) => roundTo(Number(v) || 0, 2);
  const r = closingResult(amount(opening), cash.cashIn, cash.cashOut, amount(counted), amount(taken));
  const hasCount = counted.trim() !== "";
  const tooMuch = hasCount && amount(taken) > amount(counted);

  const save = useMutation({
    mutationFn: async () => {
      if (!hasCount) throw new Error(t("closingEnterCount"));
      if (tooMuch) throw new Error(t("closingTakenTooMuch"));
      // Counting takes minutes: a sale recorded meanwhile must be in the expected cash before it is saved.
      const fresh = dayCash(await qc.fetchQuery(dayCashQuery(day)));
      if (fresh.cashIn !== cash.cashIn || fresh.cashOut !== cash.cashOut) throw new Error(t("closingChangedNow"));
      await saveDayClosing({ closing_date: day, opening_cash: amount(opening), cash_in: cash.cashIn, cash_out: cash.cashOut, counted_cash: amount(counted), taken_out: amount(taken), note: note.trim() || null });
    },
    onSuccess: () => toast.success(t("closingSaved")),
    onError: (e) => toast.error(explainError(e, t)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["day_closings"] }),
  });
  const lines = (list: DayCashLine[], minus = false) => list.filter((l) => l.amount !== 0).map((l) => <Line key={l.key} label={t(`cash_${l.key}`)} value={l.amount} minus={minus} />);
  const money = { type: "number", inputMode: "decimal", min: "0", step: "0.01", className: "num h-12 text-lg" } as const;

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <section className={card}>
        <h2 className="text-lg font-bold">{t("closingDrawer")}</h2>
        <div className="mt-3 space-y-1.5">
          <Label htmlFor="c-opening" className="text-base">{t("closingOpening")}</Label>
          <Input id="c-opening" {...money} required value={opening} onChange={(e) => { setTouched(true); setOpening(e.target.value); }} />
          <p className="text-sm text-muted-foreground">{previous ? t("closingFrom").replace("{d}", formatDate(previous.closing_date, lang)) : t("closingFirst")}</p>
          {previous && previous.closing_date < addDays(day, -1) ? <p className="rounded-xl bg-credit/20 p-3 text-sm">{t("closingGap").replace("{d}", formatDate(previous.closing_date, lang))}</p> : null}
        </div>
        <dl className="mt-3 divide-y">
          {lines(cash.inLines)}
          <Line label={t("cashInTotal")} value={cash.cashIn} strong />
          {lines(cash.outLines, true)}
          <Line label={t("cashOutTotal")} value={cash.cashOut} strong minus />
        </dl>
        <p className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t pt-3 text-lg font-bold">
          <span>{t("closingExpected")}</span>
          <span data-testid="closing-expected"><Money value={r.expected} className="text-2xl font-extrabold text-primary" /></span>
        </p>
      </section>
      <section className={cn(card, "space-y-4")}>
        <h2 className="text-lg font-bold">{t("closingCount")}</h2>
        <div className="space-y-1.5">
          <Label htmlFor="c-counted" className="text-base">{t("closingCounted")}</Label>
          <Input id="c-counted" {...money} required value={counted} onChange={(e) => setCounted(e.target.value)} />
        </div>
        {hasCount ? <Difference value={r.difference} /> : null}
        <div className="space-y-1.5">
          <Label htmlFor="c-taken" className="text-base">{t("closingTaken")}</Label>
          <Input id="c-taken" {...money} value={taken} onChange={(e) => setTaken(e.target.value)} aria-invalid={tooMuch} />
          {tooMuch ? <p role="alert" className="text-sm font-semibold text-loss">{t("closingTakenTooMuch")}</p> : hasCount ? <p className="text-sm">{t("closingLeft")}: <Money value={r.left} className="font-bold" /></p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="c-note" className="text-base">{t("note")}</Label>
          <Input id="c-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button type="submit" variant="hero" size="lg" className="w-full" disabled={save.isPending || tooMuch}><LockKeyhole /> {save.isPending ? t("loading") : t("closingSave")}</Button>
      </section>
    </form>
  );
}

function Closed({ c, now, owner }: { c: DayClosing; now: number; owner: boolean }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const reopen = useMutation({
    mutationFn: () => reopenDayClosing(c.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["day_closings"] }),
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <section className={cn(card, "space-y-4")}>
      <h2 className="flex items-center gap-2 text-lg font-bold"><LockKeyhole className="size-5 text-primary" aria-hidden /> {t("closingSaved")}</h2>
      <Difference value={c.difference ?? 0} />
      {now !== c.expected_cash ? <p role="status" className="rounded-2xl bg-credit/20 p-4">{t("closingChangedLater").replace("{n}", formatMoney(now, lang))}</p> : null}
      <dl className="divide-y">
        <Line label={t("closingOpening")} value={c.opening_cash} />
        <Line label={t("cashInTotal")} value={c.cash_in} />
        <Line label={t("cashOutTotal")} value={c.cash_out} minus />
        <Line label={t("closingExpected")} value={c.expected_cash ?? 0} strong />
        <Line label={t("closingCounted")} value={c.counted_cash} strong />
        <Line label={t("closingTaken")} value={c.taken_out} />
        <Line label={t("closingLeft")} value={c.left_cash ?? 0} />
      </dl>
      {c.note ? <p className="break-words">{t("note")}: {c.note}</p> : null}
      <p className="text-sm text-muted-foreground">{t("closedBy")}: {c.closed_by_name || t("ownerLabel")}</p>
      {owner ? <Button type="button" variant="outline" disabled={reopen.isPending} onClick={() => window.confirm(t("closingReopenConfirm")) && reopen.mutate()}><RotateCcw /> {t("closingReopen")}</Button> : null}
    </section>
  );
}

const SHOWN = 30;
function Past({ rows, onOpen }: { rows: DayClosing[]; onOpen: (day: string) => void }) {
  const { t, lang } = useI18n();
  const [count, setCount] = useState(SHOWN);
  return (
    <section className={card}>
      <h2 className="text-lg font-bold">{t("closingHistory")}</h2>
      {rows.length === 0 ? <p className="mt-2 text-muted-foreground">{t("closingNone")}</p> : (
        <ul className="mt-2 divide-y" data-testid="closing-history">
          {rows.slice(0, count).map((c) => {
            const d = c.difference ?? 0;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c.closing_date)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-3 text-left">
                  <span className="min-w-0">
                    <span className="block font-semibold">{formatDate(c.closing_date, lang)}</span>
                    <span className="block text-sm text-muted-foreground">{c.reopened_at ? t("closingReopened") : `${t("closingCounted")}: ${formatMoney(c.counted_cash, lang)}`}</span>
                  </span>
                  <span className={cn("text-right font-semibold", c.reopened_at ? "text-muted-foreground line-through" : d < 0 ? "text-loss" : d === 0 ? "text-primary" : "")}>
                    {d === 0 ? t("closingExact") : `${t(d < 0 ? "closingShort" : "closingOver")} ${formatMoney(Math.abs(d), lang)}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > count ? <Button type="button" variant="outline" className="mt-3" onClick={() => setCount(count + SHOWN)}>{t("seeAll")}</Button> : null}
    </section>
  );
}
