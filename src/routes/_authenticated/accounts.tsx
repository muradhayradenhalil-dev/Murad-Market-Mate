import { explainError } from "@/lib/errors";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CheckCircle2, Info, MessageSquareText, Paperclip, Pencil, Plus, Scale } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { AccountForm } from "@/components/shop/AccountForm";
import { DateNav } from "@/components/shop/DateNav";
import { BankCheckDialog, MovementDialog, TransferDialog, useMovementText } from "@/components/shop/AccountDialogs";
import { AccountTitle, useAccountName } from "@/components/shop/AccountTitle";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { accountDayReport, accountDayTotals, closingCheck } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  accountChecksQuery,
  accountDayQuery,
  accountTxnsQuery,
  moneyAccountsQuery,
  type MoneyAccountRow,
} from "@/lib/shop-data";
import { canOpen } from "@/lib/roles";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/accounts")({
  head: () => ({
    meta: [
      { title: "Bank & Telebirr — Murad Market Mate" },
      { name: "description", content: "Daily money in and out across bank accounts and Telebirr." },
      { property: "og:title", content: "Bank & Telebirr — Murad Market Mate" },
      { property: "og:description", content: "Daily money in and out across bank accounts and Telebirr." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccountsPage,
});

function AccountsPage() {
  const { t, lang } = useI18n();
  const { role, permissions } = Route.useRouteContext();
  const [date, setDate] = useState(todayISO());
  const [accOpen, setAccOpen] = useState(false);
  const [txnDir, setTxnDir] = useState<"in" | "out" | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const accountList = useQuery(moneyAccountsQuery());
  const txnList = useQuery(accountTxnsQuery());
  const day = useQuery(accountDayQuery(date));
  const { data: checks = [] } = useQuery(accountChecksQuery(date));
  const accounts = useMemo(() => accountList.data ?? [], [accountList.data]);
  const text = useMovementText();
  const accName = useAccountName();
  const canWrite = role !== "viewer";

  const report = useMemo(() => accountDayReport(accounts, txnList.data ?? [], date), [accounts, txnList.data, date]);
  const totals = accountDayTotals(Object.values(report));
  const totalCheck = closingCheck(totals);
  const balances = Object.fromEntries(Object.values(report).map((r) => [r.accountId, r.current]));
  // A transfer is one line: its "in" side is the same entry seen from the other account.
  const movements = (day.data ?? []).filter((x) => !(x.transfer_id && x.direction === "in"));
  const open = movements.find((x) => x.id === opened);
  const checked = accounts.find((a) => a.id === checking);
  const loading = accountList.isPending || txnList.isPending;
  const error = accountList.error ?? txnList.error;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={t("moneyAccounts")}
        action={canWrite ? <Button variant="outline" onClick={() => setAccOpen(true)}><Plus /> {t("addAccount")}</Button> : null}
      />
      {error ? <p role="alert" className="rounded-2xl border border-destructive p-4 text-destructive">{explainError(error, t)}</p> : loading ? <p className="p-6 text-center text-muted-foreground">{t("loading")}</p> : accounts.length === 0 ? (
        <p className="rounded-2xl border bg-card p-8 text-center text-muted-foreground">{t("noAccounts")}</p>
      ) : (
        <>
          {canWrite ? (
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" className="h-auto min-h-16 flex-col whitespace-normal px-1 py-2" onClick={() => setTxnDir("in")}><ArrowDownLeft className="text-profit" /> {t("moneyIn")}</Button>
              <Button variant="outline" className="h-auto min-h-16 flex-col whitespace-normal px-1 py-2" onClick={() => setTxnDir("out")}><ArrowUpRight className="text-loss" /> {t("moneyOut")}</Button>
              <Button variant="hero" className="h-auto min-h-16 flex-col whitespace-normal px-1 py-2" disabled={accounts.length < 2} onClick={() => setTransferring(true)}><ArrowLeftRight /> {t("transferShort")}</Button>
            </div>
          ) : null}
          <div className="max-w-sm"><DateNav value={date} onChange={setDate} /></div>

          <section aria-label={t("dailySummary")} className="relative overflow-hidden rounded-2xl surface-hero p-5 pb-7">
            <p className="font-semibold opacity-85">{t("dailySummary")} · {t("allAccounts")}</p>
            <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {([["dayOpening", totals.opening], ["moneyIn", totals.inflow], ["moneyOut", totals.outflow], ["dayClosing", totals.closing]] as const).map(([k, v]) => (
                <div key={k} className="min-w-0"><dt className="text-sm opacity-85">{t(k)}</dt><dd><Money value={v} className="text-lg font-bold sm:text-xl" /></dd></div>
              ))}
            </dl>
            <p data-testid="closing-check" className="mt-4 flex items-start gap-2 text-sm font-semibold">
              {totalCheck.matches ? <><CheckCircle2 className="size-5 shrink-0" aria-hidden /> {t("closingMatches")}</> : <><Info className="size-5 shrink-0" aria-hidden /> <span>{t("closingLater")} <Money value={totalCheck.later} signed />. {t("currentBalance")}: <Money value={totals.current} /></span></>}
            </p>
            <div className="tibeb absolute inset-x-0 bottom-0" aria-hidden />
          </section>

          <ul className="grid gap-4 sm:grid-cols-2" data-testid="account-cards">
            {accounts.map((a) => {
              const r = report[a.id];
              if (!r) return null;
              const real = checks.find((c) => c.account_id === a.id)?.real_balance;
              const check = closingCheck(r, real);
              return (
                <li key={a.id} className="space-y-3 rounded-2xl border bg-card p-4 shadow-soft">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                    <AccountTitle account={a} />
                    {canOpen(role, "/settings", permissions) ? <Button asChild variant="ghost" size="icon"><Link to="/settings/$page" params={{ page: "payment" }} aria-label={`${t("edit")}: ${accName(a)}`}><Pencil /></Link></Button> : null}
                  </div>
                  <div><p className="text-sm text-muted-foreground">{t("currentBalance")}</p><Money value={r.current} className={cn("text-2xl font-bold", r.current < 0 && "text-loss")} /></div>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                    <dt className="text-muted-foreground">{t("dayOpening")}</dt><dd className="text-right"><Money value={r.opening} /></dd>
                    <dt className="text-muted-foreground">{t("moneyIn")}</dt><dd className="text-right text-profit">+<Money value={r.inflow} /></dd>
                    <dt className="text-muted-foreground">{t("moneyOut")}</dt><dd className="text-right text-loss">−<Money value={r.outflow} /></dd>
                    <dt className="font-semibold">{t("dayClosing")}</dt><dd className="text-right font-semibold"><Money value={r.closing} /></dd>
                  </dl>
                  <div className="space-y-2 border-t pt-3 text-sm">
                    {check.matches ? null : <p>{t("closingLater")} <Money value={check.later} signed className="font-semibold" /></p>}
                    {check.bankDifference === null ? (r.current < 0 ? <p className="font-semibold text-loss">{t("balanceBelowZero")}</p> : null)
                      : check.bankDifference === 0 ? <p className="flex items-center gap-2 font-semibold text-profit"><CheckCircle2 className="size-5 shrink-0" aria-hidden /> {t("bankMatches")}</p>
                      : <p className="font-semibold text-loss">{t(check.bankDifference > 0 ? "bankShowsMore" : "bankShowsLess")} <Money value={Math.abs(check.bankDifference)} /></p>}
                    {canWrite ? <Button variant="outline" className="w-full" onClick={() => setChecking(a.id)}><Scale /> {t("bankCheck")}</Button> : null}
                  </div>
                </li>
              );
            })}
          </ul>

          <section className="overflow-hidden rounded-2xl border bg-card shadow-soft">
            <h2 className="border-b p-4 text-lg font-bold">{t("dayTransactions")} · {formatDate(date, lang)}</h2>
            {day.error ? <p role="alert" className="p-4 text-destructive">{explainError(day.error, t)}</p> : day.isPending ? <p className="p-6 text-center text-muted-foreground">{t("loading")}</p> : movements.length === 0 ? (
              <p className="p-8 text-center text-muted-foreground">{t("noTransactions")}</p>
            ) : (
              <ul className="divide-y" data-testid="movements">
                {movements.map((x) => {
                  const m = text(x, accounts);
                  const isIn = x.direction === "in";
                  const moved = m.source === "transfer";
                  return (
                    <li key={x.id}>
                      <button type="button" onClick={() => setOpened(x.id)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-4 text-left active:bg-muted">
                        <span className={cn("flex size-9 items-center justify-center rounded-full bg-muted", moved ? "text-primary" : isIn ? "text-profit" : "text-loss")} aria-hidden>
                          {moved ? <ArrowLeftRight className="size-4" /> : isIn ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                        </span>
                        <span className="min-w-0">
                          <span className="line-clamp-2 break-words font-semibold leading-snug">{m.label}{m.who ? ` · ${m.who}` : ""}</span>
                          {moved ? null : <span className="mt-0.5 block break-words text-sm text-muted-foreground">{accName(accounts.find((a) => a.id === x.account_id))}</span>}
                          {x.debt_payments?.proof_path || x.expenses?.proof_path ? <span className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-primary"><Paperclip className="size-4" aria-hidden /> {t("receiptPhoto")}</span> : null}
                        </span>
                        <Money value={moved || isIn ? Number(x.amount) : -Number(x.amount)} className={cn("whitespace-nowrap text-right font-bold", !moved && (isIn ? "text-profit" : "text-loss"))} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
      {canOpen(role, "/payment-sms", permissions) ? (
        <Link to="/payment-sms" className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border bg-card p-4 shadow-soft active:bg-muted">
          <MessageSquareText className="size-6 text-primary" aria-hidden />
          <span className="min-w-0"><span className="block font-semibold">{t("paymentSms")}</span><span className="block text-sm text-muted-foreground">{t("paymentSmsSub")}</span></span>
        </Link>
      ) : null}

      <AccountDialog open={accOpen} onOpenChange={setAccOpen} />
      <TxnDialog direction={txnDir} onClose={() => setTxnDir(null)} accounts={accounts} defaultDate={date} />
      {transferring ? <TransferDialog accounts={accounts} balances={balances} date={date} onClose={() => setTransferring(false)} /> : null}
      {checked && report[checked.id] ? <BankCheckDialog account={checked} day={date} closing={report[checked.id]!.closing} saved={checks.find((c) => c.account_id === checked.id)?.real_balance ?? null} onClose={() => setChecking(null)} /> : null}
      {open ? <MovementDialog movement={open} accounts={accounts} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}

function AccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("addAccount")}</DialogTitle>
        </DialogHeader>
        <AccountForm onSaved={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TxnDialog({
  direction,
  onClose,
  accounts,
  defaultDate,
}: {
  direction: "in" | "out" | null;
  onClose: () => void;
  accounts: MoneyAccountRow[];
  defaultDate: string;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const open = direction !== null;
  const [dir, setDir] = useState<"in" | "out">("in");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(defaultDate);
  useEffect(() => {
    if (direction) {
      setDir(direction);
      setAccountId(accounts[0]?.id ?? "");
      setAmount("");
      setDescription("");
      setDate(defaultDate);
    }
  }, [direction, accounts, defaultDate]);
  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const { error } = await supabase.from("account_transactions").insert({
        account_id: accountId,
        direction: dir,
        amount: value,
        txn_date: date,
        description: description.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("transactionSaved"));
      qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("newTransaction")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid grid-cols-2 gap-2">
            {(["in", "out"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={dir === d}
                onClick={() => setDir(d)}
                className={cn(
                  "rounded-lg border px-2 py-2.5 text-sm font-semibold",
                  dir === d ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                )}
              >
                {t(d === "in" ? "moneyIn" : "moneyOut")}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label>{t("account")}</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-amount">{t("amount")}</Label>
            <Input id="t-amount" type="number" inputMode="decimal" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-desc">{t("description")}</Label>
            <Input id="t-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-date">{t("date")}</Label>
            <Input id="t-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending || !accountId}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
