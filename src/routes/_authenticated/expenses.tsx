import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Paperclip, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAccountName } from "@/components/shop/AccountTitle";
import { PageHeader } from "@/components/shop/AppShell";
import { catName, CategoryTiles, ExpenseDialog, expenseIcon, type ExpensePreset } from "@/components/shop/ExpenseDialog";
import { RecurringPayments } from "@/components/shop/RecurringPayments";
import { Money } from "@/components/shop/Money";
import { PaymentProofBody } from "@/components/shop/PaymentProof";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { explainError } from "@/lib/errors";
import { fixedCosts, roundTo, totalsByCategory, type ExpenseCovers, type FixedCost } from "@/lib/finance";
import { addDays, formatDate, monthRange, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { recurringRulesQuery } from "@/lib/recurring-payments";
import { deleteRow, expensesRangeQuery, moneyAccountsQuery, saveShopProfile, shopProfileQuery, type Expense } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — Murad Market Mate" },
      { name: "description", content: "Log rent, utilities, salaries and other overhead costs." },
      { property: "og:title", content: "Expenses — Murad Market Mate" },
      { property: "og:description", content: "Log rent, utilities, salaries and other overhead costs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExpensesPage,
});

const card = "rounded-2xl border bg-card p-4 shadow-soft";

function ExpensesPage() {
  const { t, lang } = useI18n();
  const { role } = Route.useRouteContext();
  const today = todayISO();
  const [period, setPeriod] = useState<"week" | "month">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [category, setCategory] = useState<string | null>(null);
  const [adding, setAdding] = useState<ExpensePreset | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const range = period === "week" ? { from: addDays(today, -6), to: today } : monthRange(month);
  const { data = [], isPending, error } = useQuery(expensesRangeQuery(range.from, range.to));
  const canWrite = role !== "viewer";

  const total = roundTo(data.reduce((s, e) => s + Number(e.amount), 0), 2);
  const byCat = useMemo(() => Object.entries(totalsByCategory(data)).sort((a, z) => z[1] - a[1]), [data]);
  const list = category ? data.filter((e) => e.category === category) : data;
  const opened = data.find((e) => e.id === openId);
  const choose = (p: "week" | "month", m = today.slice(0, 7)) => { setPeriod(p); setMonth(m); setCategory(null); };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title={t("expenses")} />
      {canWrite ? (
        <section aria-label={t("addExpense")}>
          <h2 className="mb-2 text-lg font-bold">{t("addExpense")}</h2>
          <CategoryTiles onPick={(c) => setAdding({ category: c })} />
        </section>
      ) : null}

      <FixedCosts canWrite={canWrite} onRecord={setAdding} />

      <section className={card} aria-label={t("byCategory")}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={period === "week" ? "default" : "outline"} aria-pressed={period === "week"} onClick={() => choose("week")}>{t("thisWeek")}</Button>
          <Button type="button" variant={period === "month" && month === today.slice(0, 7) ? "default" : "outline"} aria-pressed={period === "month" && month === today.slice(0, 7)} onClick={() => choose("month")}>{t("thisMonth")}</Button>
          <Input type="month" aria-label={t("month")} max={today.slice(0, 7)} value={period === "month" ? month : ""} onChange={(e) => e.target.value && choose("month", e.target.value)} className="h-9 w-40" />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">{formatDate(range.from, lang)} – {formatDate(range.to > today ? today : range.to, lang)}</p>
        <Money value={total} className="block text-3xl font-extrabold" />
        <ul className="mt-3 space-y-1" data-testid="category-totals">
          {byCat.map(([c, v]) => {
            const Icon = expenseIcon(c);
            const pct = total > 0 ? Math.round((v / total) * 100) : 0;
            return (
              <li key={c}>
                <button type="button" aria-pressed={category === c} onClick={() => setCategory(category === c ? null : c)} className={cn("w-full rounded-xl p-2 text-left", category === c && "bg-muted")}>
                  <span className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 font-semibold"><Icon className="size-5 text-primary" aria-hidden /><span className="min-w-0 break-words">{catName(t, c)} <span className="num font-normal text-muted-foreground">{pct}%</span></span><Money value={v} /></span>
                  <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        <h2 className="flex min-h-14 items-center justify-between gap-2 border-b px-4 text-lg font-bold">{category ? catName(t, category) : t("expenses")}{category ? <Button type="button" size="sm" variant="ghost" onClick={() => setCategory(null)}><X /> {t("collect_all")}</Button> : null}</h2>
        {error ? <p role="alert" className="p-4 text-destructive">{explainError(error, t)}</p> : list.length === 0 ? <p className="p-8 text-center text-muted-foreground">{t(isPending ? "loading" : "noExpenses")}</p> : (
          <ul className="divide-y" data-testid="expense-list">
            {list.map((e) => {
              const Icon = expenseIcon(e.category);
              return (
                <li key={e.id}>
                  <button type="button" onClick={() => setOpenId(e.id)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-4 text-left active:bg-muted">
                    <span className="flex size-9 items-center justify-center rounded-full bg-muted text-primary"><Icon className="size-5" aria-hidden /></span>
                    <span className="min-w-0"><span className="line-clamp-2 break-words font-semibold">{catName(t, e.category)}{e.description ? ` · ${e.description}` : ""}</span><span className="block text-sm text-muted-foreground">{formatDate(e.expense_date, lang)} · {t(e.method as DictKey)}</span>
                      {e.proof_path ? <span className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-primary"><Paperclip className="size-4" aria-hidden /> {t("receiptPhoto")}</span> : null}</span>
                    <Money value={Number(e.amount)} className="whitespace-nowrap font-bold" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <RecurringPayments />
      {role === "owner" ? <DailyNetSwitch /> : null}
      <ExpenseDialog open={adding !== null} preset={adding} onOpenChange={(o) => !o && setAdding(null)} />
      {opened ? <ExpenseDetails expense={opened} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

/** The owner decides whether the Dashboard shows net profit for the day. */
function DailyNetSwitch() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: shop } = useQuery(shopProfileQuery());
  const save = useMutation({
    mutationFn: (on: boolean) => saveShopProfile({ daily_net_profit: on }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["shop_profile"] }); toast.success(t("saved")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (!shop) return null;
  return (
    <label className={cn(card, "grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3")}>
      <span><span className="block font-bold">{t("dailyNetTitle")}</span><span className="block text-sm text-muted-foreground">{t("dailyNetHint")}</span></span>
      <Switch aria-label={t("dailyNetTitle")} checked={shop.profile?.daily_net_profit ?? false} disabled={save.isPending} onCheckedChange={(on) => save.mutate(on)} />
    </label>
  );
}

/** Rent, tax and other fixed costs this month: paid, due, or no longer being recorded. */
function FixedCosts({ canWrite, onRecord }: { canWrite: boolean; onRecord: (p: ExpensePreset) => void }) {
  const { t, lang } = useI18n();
  const today = todayISO();
  const rules = useQuery(recurringRulesQuery());
  const month = useQuery(expensesRangeQuery(`${today.slice(0, 7)}-01`, today));
  const rows = useMemo(() => (rules.data && month.data ? fixedCosts(rules.data, month.data, today) : []), [rules.data, month.data, today]);
  if (!rows.length) return null;
  const problem = (r: FixedCost) => !!r.due || (!!r.stopped && r.lastPaid !== today);
  const preset = (r: FixedCost): ExpensePreset => ({ category: r.category, amount: r.amount, covers: r.frequency as ExpenseCovers, description: r.name, ...(r.due ? { date: r.due.since } : {}) });
  return (
    <section className={card} aria-label={t("fixedCosts")} data-testid="fixed-costs">
      <h2 className="text-lg font-bold">{t("fixedCosts")}</h2>
      <ul className="mt-1 divide-y">
        {rows.map((r) => {
          const Icon = expenseIcon(r.category);
          return (
            <li key={r.category} className="space-y-2 py-3">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                <Icon className="mt-0.5 size-5 text-primary" aria-hidden />
                <div className="min-w-0">
                  <p className="font-bold">{catName(t, r.category)} · <Money value={r.amount} /> <span className="font-normal text-muted-foreground">{t(`freq_${r.frequency}` as DictKey)}</span></p>
                  <p className="text-sm text-muted-foreground">{t("paidThisMonth").replace("{n}", String(r.paidTimes))}{r.lastPaid ? ` · ${t("lastPaid")} ${formatDate(r.lastPaid, lang)}` : ""}</p>
                </div>
                <Money value={r.paid} className="font-bold" />
              </div>
              {r.due ? <p className="flex items-start gap-2 text-sm font-semibold text-loss"><AlertTriangle className="size-5 shrink-0" aria-hidden /><span>{t("dueNotRecorded").replace("{n}", String(r.due.times)).replace("{d}", formatDate(r.due.since, lang))}: <Money value={r.due.amount} /></span></p>
                : r.stopped ? <p className="flex items-start gap-2 text-sm font-semibold"><AlertTriangle className="size-5 shrink-0 text-credit" aria-hidden />{r.stopped.on ? t("autoStoppedOn").replace("{d}", formatDate(r.stopped.on, lang)) : t("autoNotRunning")}</p>
                : <p className="flex items-start gap-2 text-sm font-semibold text-profit"><CheckCircle2 className="size-5 shrink-0" aria-hidden />{t("allPaid")}{r.next ? ` · ${t("nextDue")} ${formatDate(r.next, lang)}` : ""}</p>}
              {canWrite && problem(r) ? <Button type="button" variant="outline" onClick={() => onRecord(preset(r))}>{t("recordNow")}</Button> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ExpenseDetails({ expense: e, onClose }: { expense: Expense; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { role, permissions } = Route.useRouteContext();
  const qc = useQueryClient();
  const { data: accounts = [] } = useQuery(moneyAccountsQuery());
  const accName = useAccountName();
  const account = accounts.find((a) => a.id === e.account_id);
  const del = useMutation({
    mutationFn: () => deleteRow("expenses", e.id),
    onSuccess: () => { toast.success(t("deleted")); void qc.invalidateQueries(); onClose(); },
    onError: (err) => toast.error(explainError(err, t)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{catName(t, e.category)}</DialogTitle><DialogDescription>{formatDate(e.expense_date, lang)} · {t(e.method as DictKey)}{account ? ` · ${accName(account)}` : ""}{e.spread_days > 1 ? ` · ${t("coversDays").replace("{n}", String(e.spread_days))}` : ""}</DialogDescription></DialogHeader>
        <Money value={Number(e.amount)} className="text-3xl font-extrabold" />
        {e.description ? <p className="break-words text-lg">{e.description}</p> : null}
        <section aria-label={t("receiptPhoto")}><h3 className="mb-2 font-semibold">{t("receiptPhoto")}</h3><PaymentProofBody payment={{ ...e, paid_on: e.expense_date, kind: "expense" }} /></section>
        {role !== "viewer" && permissions.delete_records ? <Button type="button" variant="outline" className="text-destructive" disabled={del.isPending} onClick={() => window.confirm(t("confirmDelete")) && del.mutate()}><Trash2 /> {t("delete")}</Button> : null}
      </DialogContent>
    </Dialog>
  );
}
