import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, LockKeyhole, RotateCcw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { DateNav } from "@/components/shop/DateNav";
import { PushAlertsButton } from "@/components/shop/PushAlertsButton";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { explainError } from "@/lib/errors";
import { closers, sumOf, type DayState } from "@/lib/day-closing";
import { closingResult, roundTo } from "@/lib/finance";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { entryDate, waitingEntries } from "@/lib/outbox";
import { closeDay, dayClosingsQuery, dayStateQuery, reopenDayClosing, type DayClosing } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/closing")({
  validateSearch: (search: Record<string, unknown>): { day?: string; by?: string } => {
    const day = search["day"];
    const by = search["by"];
    return {
      ...(typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && day < todayISO() ? { day } : {}),
      ...(typeof by === "string" && by ? { by } : {}),
    };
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
const signed = (n: number, lang: "en" | "am") => `${n < 0 ? "−" : n > 0 ? "+" : ""}${formatMoney(Math.abs(n), lang)}`;

function ClosingPage() {
  const { t } = useI18n();
  const { role, user } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const { day: chosen, by } = Route.useSearch();
  const day = chosen ?? todayISO();
  const state = useQuery(dayStateQuery(day));
  const closings = useQuery(dayClosingsQuery());
  const error = state.error ?? closings.error;
  const active = closings.data?.find((c) => c.closing_date === day && !c.reopened_at);
  const open = (d: string) => navigate({ to: ".", search: (prev) => ({ ...(prev.by ? { by: prev.by } : {}), ...(d === todayISO() ? {} : { day: d }) }) });

  return (
    <div className="mx-auto max-w-3xl space-y-5 text-base">
      <PageHeader title={t("dayClosingTitle")} subtitle={t("dayClosingSub")} />
      <DateNav value={day} onChange={open} />
      {error ? (
        <p role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-destructive">{explainError(error, t)}</p>
      ) : !state.data || !closings.data ? (
        <p className="text-muted-foreground">{t("loading")}</p>
      ) : (
        <>
          <Totals s={active?.totals ? (active.totals as unknown as DayState) : state.data} />
          {active ? (
            <Closed c={active} now={roundTo(active.opening_cash + state.data.cash_in - state.data.cash_out, 2)} owner={role === "owner"} />
          ) : (
            <CloseForm key={day} day={day} state={state.data} userId={user.id} fixed={role === "cashier"} />
          )}
        </>
      )}
      {closings.data ? <Past rows={closings.data} by={role === "owner" ? by : undefined} canFilter={role === "owner"} onOpen={open} onFilter={(id) => navigate({ to: ".", search: (prev) => ({ ...(prev.day ? { day: prev.day } : {}), ...(id ? { by: id } : {}) }) })} /> : null}
      {role === "cashier" ? <PushAlertsButton /> : null}
    </div>
  );
}

function Totals({ s }: { s: DayState }) {
  const { t } = useI18n();
  const parts = (["cash", "telebirr", "bank"] as const).filter((m) => Number(s.payments[m]) !== 0);
  return (
    <section className={card} data-testid="closing-totals">
      <h2 className="text-lg font-bold">{t("closingTotals")}</h2>
      <dl className="mt-2 divide-y">
        <Line label={t("cash_sales")} value={s.sales.cash} />
        <Line label={t("telebirr")} value={s.sales.telebirr} />
        <Line label={t("bank")} value={s.sales.bank} />
        <Line label={t("closingCredit")} value={s.sales.credit} />
        <Line label={t("closingDebtPaid")} value={sumOf(s.payments)} hint={parts.length ? parts.map((m) => <span key={m} className="mr-3 inline-block">{t(m)} <Money value={s.payments[m]} /></span>) : null} />
        <Line label={t("closingCashExpenses")} value={s.out.expenses} />
      </dl>
    </section>
  );
}

function Line({ label, value, strong, minus, hint }: { label: string; value: number; strong?: boolean; minus?: boolean; hint?: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2.5">
      <dt className={cn(strong && "font-bold")}>{label}{hint ? <span className="block text-sm font-normal text-muted-foreground">{hint}</span> : null}</dt>
      <dd>{minus && value > 0 ? "−" : ""}<Money value={value} className={cn("font-semibold", strong && "text-xl font-extrabold")} /></dd>
    </div>
  );
}

const TONES = { short: "border-destructive/50 bg-destructive/10 text-destructive", over: "border-primary/40 bg-primary/10 text-primary", exact: "border-primary/40 bg-primary/10 text-primary" };
function Difference({ value }: { value: number }) {
  const { t, lang } = useI18n();
  const kind = value < 0 ? "short" : value > 0 ? "over" : "exact";
  const Icon = kind === "exact" ? CheckCircle2 : AlertTriangle;
  return (
    <p role="status" data-testid="closing-difference" className={cn("flex items-center gap-3 rounded-2xl border p-4 text-lg font-bold", TONES[kind])}>
      <Icon className="size-6 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{t(kind === "short" ? "closingShort" : kind === "over" ? "closingOver" : "closingExact")}</span>
      {value !== 0 ? <span className="num">{signed(value, lang)}</span> : null}
    </p>
  );
}

function CloseForm({ day, state, userId, fixed }: { day: string; state: DayState; userId: string; fixed: boolean }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const start = state.opening == null ? "" : String(state.opening);
  const [opening, setOpening] = useState(start);
  const [touched, setTouched] = useState(false);
  const [counted, setCounted] = useState("");
  const [taken, setTaken] = useState("");
  const [note, setNote] = useState("");
  // The starting cash follows the last closing until it is typed over.
  useEffect(() => { if (!touched) setOpening(start); }, [start, touched]);
  const amount = (v: string) => roundTo(Number(v) || 0, 2);
  const r = closingResult(amount(opening), state.cash_in, state.cash_out, amount(counted), amount(taken));
  const hasCount = counted.trim() !== "";
  const tooMuch = hasCount && amount(taken) > amount(counted);

  const save = useMutation({
    mutationFn: async () => {
      if (!hasCount) throw new Error(t("closingEnterCount"));
      if (tooMuch) throw new Error(t("closingTakenTooMuch"));
      if ((await waitingEntries(userId)).some((e) => entryDate(e) === day)) throw new Error(t("closingPending"));
      // Counting takes minutes: the database refuses when a record came in meanwhile.
      await closeDay({ day, opening: amount(opening), counted: amount(counted), taken: amount(taken), note: note.trim(), state });
    },
    onSuccess: () => toast.success(t("closingSaved")),
    onError: (e) => toast.error(explainError(e, t)),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ["day_closings"] }), qc.invalidateQueries({ queryKey: ["day_cash"] })]),
  });
  const lines = (list: Record<string, number>, minus = false) => Object.entries(list).filter(([, n]) => Number(n) !== 0).map(([k, n]) => <Line key={k} label={t(`cash_${k}` as DictKey)} value={n} minus={minus} />);
  const money = { type: "number", inputMode: "decimal", min: "0", step: "0.01", className: "num h-12 text-lg" } as const;

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <section className={card}>
        <h2 className="text-lg font-bold">{t("closingDrawer")}</h2>
        <div className="mt-3 space-y-1.5">
          <Label htmlFor="c-opening" className="text-base">{t("closingOpening")}</Label>
          <Input id="c-opening" {...money} required readOnly={fixed && state.opening != null} value={opening} onChange={(e) => { setTouched(true); setOpening(e.target.value); }} />
          <p className="text-sm text-muted-foreground">{state.previous ? t("closingFrom").replace("{d}", formatDate(state.previous, lang)) : t("closingFirst")}{fixed && state.opening != null ? ` ${t("closingFixed")}` : ""}</p>
          {state.gap && state.previous ? <p className="rounded-xl bg-credit/20 p-3 text-sm">{t("closingGap").replace("{d}", formatDate(state.previous, lang))}</p> : null}
        </div>
        <dl className="mt-3 divide-y">
          {lines(state.in)}
          <Line label={t("cashInTotal")} value={state.cash_in} strong />
          {lines(state.out, true)}
          <Line label={t("cashOutTotal")} value={state.cash_out} strong minus />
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
          <Label htmlFor="c-note" className="text-base">{t("closingNote")}</Label>
          <Textarea id="c-note" rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="text-sm text-muted-foreground">{t("closingLocks")}</p>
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
      <p className="text-sm text-muted-foreground">{t("closingBy")}: {c.closed_by_name || t("ownerLabel")}</p>
      {owner ? <Button type="button" variant="outline" disabled={reopen.isPending} onClick={() => window.confirm(t("closingReopenConfirm")) && reopen.mutate()}><RotateCcw /> {t("closingReopen")}</Button> : null}
    </section>
  );
}

const SHOWN = 30;
function Past({ rows, by, canFilter, onOpen, onFilter }: { rows: DayClosing[]; by: string | undefined; canFilter: boolean; onOpen: (day: string) => void; onFilter: (id?: string) => void }) {
  const { t, lang } = useI18n();
  const [count, setCount] = useState(SHOWN);
  const people = closers(rows);
  const list = by ? rows.filter((c) => c.closed_by === by) : rows;
  return (
    <section className={card}>
      <h2 className="text-lg font-bold">{t("closingHistory")}</h2>
      {canFilter && (people.length > 1 || by) ? (
        <div role="group" aria-label={t("closingBy")} className="mt-3 flex flex-wrap gap-2">
          <Button type="button" size="sm" aria-pressed={!by} variant={by ? "outline" : "default"} onClick={() => onFilter()}>{t("closingEveryone")}</Button>
          {people.map((p) => <Button key={p.id} type="button" size="sm" aria-pressed={by === p.id} variant={by === p.id ? "default" : "outline"} onClick={() => onFilter(p.id)}>{p.name || t("ownerLabel")}</Button>)}
        </div>
      ) : null}
      {list.length === 0 ? <p className="mt-2 text-muted-foreground">{t("closingNone")}</p> : (
        <ul className="mt-2 divide-y" data-testid="closing-history">
          {list.slice(0, count).map((c) => {
            const d = c.difference ?? 0;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c.closing_date)} className="w-full py-3 text-left">
                  <span className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                    <span className="font-semibold">{formatDate(c.closing_date, lang)}</span>
                    <span className={cn("num text-right font-bold", c.reopened_at ? "text-muted-foreground line-through" : d < 0 ? "text-loss" : "text-primary")}>{d === 0 ? t("closingExact") : signed(d, lang)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{t("closingBy")}: {c.closed_by_name || t("ownerLabel")}{c.reopened_at ? ` · ${t("closingReopened")}` : ""}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground"><span className="mr-3 inline-block">{t("closingExpected")}: <Money value={c.expected_cash ?? 0} /></span><span className="inline-block">{t("closingCounted")}: <Money value={c.counted_cash} /></span></span>
                  {c.note ? <span className="mt-0.5 block break-words text-sm">{c.note}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > count ? <Button type="button" variant="outline" className="mt-3" onClick={() => setCount(count + SHOWN)}>{t("seeAll")}</Button> : null}
    </section>
  );
}
