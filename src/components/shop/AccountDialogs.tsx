import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { ArrowDown, CheckCircle2, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { accountTxnSource, roundTo, type AccountTxnSource } from "@/lib/finance";
import { formatDate, formatMoney } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { addTransfer, deleteMovement, saveAccountCheck, type DayMovement, type MoneyAccountRow } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { AccountTitle, useAccountName } from "./AccountTitle";
import { Money } from "./Money";
import { PaymentProofBody } from "./PaymentProof";

const selectCls = "h-12 w-full rounded-md border border-input bg-background px-3 text-base";
const HOME = { sale: "/sales", expense: "/expenses", equb: "/equb", supplier: "/suppliers", loan: "/loans" } as const satisfies Partial<Record<AccountTxnSource, string>>;

/** What a movement is and who or what it belongs to. */
export function useMovementText() {
  const { t } = useI18n();
  const name = useAccountName();
  return (x: DayMovement, accounts: MoneyAccountRow[]) => {
    const source = accountTxnSource(x);
    const acc = (id: string | undefined) => name(accounts.find((a) => a.id === id));
    const items = [...new Set((x.sales?.sale_items ?? []).map((i) => i.item_name).filter((n): n is string => !!n))];
    const who =
      source === "sale" ? [x.sales?.customers?.name, items.join(", ")].filter(Boolean).join(" · ")
      : source === "payment" ? x.debt_payments?.customers?.name
      : source === "supplier" ? x.supplier_entries?.suppliers?.name
      : source === "equb" ? x.equb_entries?.equb_groups?.name
      : source === "loan" ? (x.personal_loans?.borrower_name ?? x.loan_repayments?.personal_loans?.borrower_name)
      : source === "expense" ? (x.expenses?.description || x.description)
      : source === "transfer" ? `${acc(x.account_transfers?.from_account_id)} → ${acc(x.account_transfers?.to_account_id)}`
      : x.description;
    const label = source === "loan" ? t(x.loan_repayment_id ? "src_loanBack" : "src_loan") : source === "equb" ? t(x.direction === "in" ? "cash_equbPayout" : "cash_equbContribution") : t(source ? `src_${source}` : x.direction === "in" ? "moneyIn" : "moneyOut");
    const note = x.debt_payments?.note ?? x.supplier_entries?.note ?? x.equb_entries?.note ?? x.personal_loans?.note ?? x.loan_repayments?.note ?? x.account_transfers?.note ?? null;
    return { source, label, who: who?.trim() || "", note: note?.trim() || "" };
  };
}

/** Everything about one movement: where it came from, its receipt photo, and where to change it. */
export function MovementDialog({ movement: x, accounts, onClose }: { movement: DayMovement; accounts: MoneyAccountRow[]; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { permissions, role } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const { source, label, who, note } = useMovementText()(x, accounts);
  const own = accounts.filter((a) => (source === "transfer" ? [x.account_transfers?.from_account_id, x.account_transfers?.to_account_id].includes(a.id) : a.id === x.account_id))
    .sort((a, b) => Number(a.id === x.account_transfers?.to_account_id) - Number(b.id === x.account_transfers?.to_account_id));
  const photo = x.debt_payments ?? (x.expenses ? { ...x.expenses, paid_on: x.expenses.expense_date, kind: "expense" as const } : null);
  const remove = useMutation({
    mutationFn: () => deleteMovement(x),
    onSuccess: () => { toast.success(t("deleted")); void qc.invalidateQueries(); onClose(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const link = "inline-flex min-h-11 items-center font-semibold text-primary underline";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{formatDate(x.txn_date, lang)}</DialogDescription>
        </DialogHeader>
        <Money value={source === "transfer" || x.direction === "in" ? Number(x.amount) : -Number(x.amount)} className={cn("text-3xl font-extrabold", source !== "transfer" && (x.direction === "in" ? "text-profit" : "text-loss"))} />
        {who && source !== "transfer" ? <p className="break-words text-lg font-semibold">{who}</p> : null}
        {note ? <p className="break-words text-muted-foreground">{note}</p> : null}
        <div className="space-y-2 rounded-xl border p-3">
          {own.map((a, i) => <div key={a.id}>{i > 0 ? <ArrowDown className="mb-2 ml-3 size-5 text-muted-foreground" aria-label={t("transferTo")} /> : null}<AccountTitle account={a} /></div>)}
        </div>
        {photo ? (
          <section aria-label={t("receiptPhoto")}><h3 className="mb-2 font-semibold">{t("receiptPhoto")}</h3><PaymentProofBody payment={photo} /></section>
        ) : null}
        {source === "payment" && x.debt_payments ? <Link to="/credit/$customerId" params={{ customerId: x.debt_payments.customer_id }} className={link}>{t("openRecord")}</Link>
          : source && source in HOME ? <Link to={HOME[source as keyof typeof HOME]} className={link}>{t("openRecord")}</Link> : null}
        {(source === null || source === "transfer") && role !== "viewer" && permissions.delete_records ? (
          <Button type="button" variant="outline" className="text-destructive" disabled={remove.isPending} onClick={() => window.confirm(t("confirmDelete")) && remove.mutate()}><Trash2 /> {t("delete")}</Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AccountSelect({ id, label, value, onChange, accounts, balances }: { id: string; label: string; value: string; onChange: (v: string) => void; accounts: MoneyAccountRow[]; balances: Record<string, number> }) {
  const { lang } = useI18n();
  const name = useAccountName();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{name(a)} · {formatMoney(balances[a.id] ?? 0, lang)}</option>)}
      </select>
    </div>
  );
}

/** Moves money between two of the shop's accounts as one entry. */
export function TransferDialog({ accounts, balances, date: day, onClose }: { accounts: MoneyAccountRow[]; balances: Record<string, number>; date: string; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const first = accounts.find((a) => a.kind === "telebirr") ?? accounts[0];
  const [from, setFrom] = useState(first?.id ?? "");
  const [to, setTo] = useState(accounts.find((a) => a.id !== first?.id)?.id ?? "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(day);
  const [note, setNote] = useState("");
  const value = Number(amount);
  const left = roundTo((balances[from] ?? 0) - value, 2);
  const save = useMutation({
    mutationFn: () => addTransfer({ from_account_id: from, to_account_id: to, amount: value, transfer_date: date, note: note.trim() || null }),
    onSuccess: () => { toast.success(t("transferSaved")); void qc.invalidateQueries(); onClose(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t("transfer")}</DialogTitle><DialogDescription>{t("transferHint")}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (value > 0 && from !== to) save.mutate(); }}>
          {/* Choosing the same account on both sides swaps them. */}
          <AccountSelect id="tr-from" label={t("transferFrom")} value={from} accounts={accounts} balances={balances} onChange={(v) => { if (v === to) setTo(from); setFrom(v); }} />
          <AccountSelect id="tr-to" label={t("transferTo")} value={to} accounts={accounts} balances={balances} onChange={(v) => { if (v === from) setFrom(to); setTo(v); }} />
          <div className="space-y-1.5"><Label htmlFor="tr-amount">{t("amount")}</Label><Input id="tr-amount" type="number" inputMode="decimal" min="0.01" step="0.01" required className="num h-12 text-lg" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {value > 0 && left < 0 ? <p role="status" className="text-sm font-semibold text-loss">{t("transferBelowZero")} <Money value={left} /></p> : null}
          </div>
          <div className="space-y-1.5"><Label htmlFor="tr-date">{t("date")}</Label><Input id="tr-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="tr-note">{t("note")}</Label><Input id="tr-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={save.isPending}>{save.isPending ? t("loading") : t("transferSave")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Compares the app's closing with the balance the bank or Telebirr app shows, and can record what is missing. */
export function BankCheckDialog({ account, day, closing, saved, onClose }: { account: MoneyAccountRow; day: string; closing: number; saved: number | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [text, setText] = useState(saved == null ? "" : String(saved));
  const typed = text.trim() !== "" && Number.isFinite(Number(text));
  const diff = typed ? roundTo(Number(text) - closing, 2) : null;
  const save = useMutation({
    mutationFn: async (fix: boolean) => {
      if (diff === null) throw new Error(t("amountRequired"));
      if (fix && diff !== 0) {
        const { error } = await supabase.from("account_transactions").insert({ account_id: account.id, direction: diff > 0 ? "in" : "out", amount: Math.abs(diff), txn_date: day, description: t("checkCorrection") });
        if (error) throw error;
      }
      await saveAccountCheck({ account_id: account.id, check_date: day, real_balance: Number(text) });
    },
    onSuccess: () => { toast.success(t("saved")); void qc.invalidateQueries(); onClose(); },
    // A correction may already be saved: the reload shows the true closing before another try.
    onError: (e) => { toast.error(explainError(e, t)); void qc.invalidateQueries(); },
  });
  const line = (label: string, value: ReactNode) => <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{label}</span>{value}</p>;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t("bankCheck")}</DialogTitle><DialogDescription>{t("bankCheckHint").replace("{d}", formatDate(day, lang))}</DialogDescription></DialogHeader>
        <AccountTitle account={account} />
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(false); }}>
          <div className="space-y-1.5"><Label htmlFor="bank-real">{t("bankRealBalance")}</Label><Input id="bank-real" type="number" inputMode="decimal" step="0.01" required className="num h-12 text-lg" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div className="space-y-1 rounded-xl bg-muted p-3">
            {line(t("dayClosing"), <Money value={closing} className="font-bold" />)}
            {diff === null ? null : diff === 0 ? <p role="status" className="flex items-center gap-2 font-bold text-profit"><CheckCircle2 className="size-5" aria-hidden /> {t("bankMatches")}</p> : <div role="status">{line(t(diff > 0 ? "bankShowsMore" : "bankShowsLess"), <Money value={Math.abs(diff)} className="font-bold text-loss" />)}</div>}
          </div>
          {diff ? <p className="text-sm text-muted-foreground">{t("bankDiffHint")}</p> : null}
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={save.isPending || diff === null}>{save.isPending ? t("loading") : t("save")}</Button>
          {diff ? <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={save.isPending} onClick={() => window.confirm(t("bankFixConfirm")) && save.mutate(true)}>{t(diff > 0 ? "bankFixIn" : "bankFixOut").replace("{a}", formatMoney(Math.abs(diff), lang))}</Button> : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
