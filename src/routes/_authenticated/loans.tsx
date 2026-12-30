import { explainError } from "@/lib/errors";
import { getRouteApi, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { Check, Plus, Printer, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { AccountPicker } from "@/components/shop/AccountPicker";
import { Money } from "@/components/shop/Money";
import { MethodBadge } from "@/components/shop/MethodBadge";
import { useMethods } from "@/components/shop/MethodBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { loanSummary, RECEIVE_METHODS, type LoanStatus, type ReceiveMethod } from "@/lib/finance";
import { addDays, formatMoney, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { printBrowserReceipt } from "@/lib/print-receipt";
import { confirmLoan, customersQuery, deleteRow, loansQuery, loanRepaymentsQuery, shopProfileQuery, type PersonalLoan, type LoanRepayment } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/loans")({
  head: () => ({ meta: [
    { title: "Personal loans — Murad Market Mate" },
    { name: "description", content: "Track money lent to individuals, repayments, due dates and outstanding balances." },
    { property: "og:title", content: "Personal loans — Murad Market Mate" },
    { property: "og:description", content: "Track money lent to individuals, repayments, due dates and outstanding balances." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loader: async ({ context }) => {
    await Promise.all([context.queryClient.ensureQueryData(loansQuery()), context.queryClient.ensureQueryData(loanRepaymentsQuery())]);
  },
  component: LoansPage,
});

function LoansPage() {
  const { t, lang } = useI18n();
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const { data: loans } = useSuspenseQuery(loansQuery());
  const { data: repayments } = useSuspenseQuery(loanRepaymentsQuery());
  const { data: shop } = useQuery(shopProfileQuery());
  const [newLoan, setNewLoan] = useState(false);
  const [target, setTarget] = useState<PersonalLoan | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LoanStatus | "all">("all");
  const today = todayISO();
  const summaries = loans.map((l) => ({ loan: l, ...loanSummary(l, repayments, today) }));
  const refresh = () => { void qc.invalidateQueries(); };
  const del = useMutation({
    mutationFn: (id: string) => deleteRow("loan_repayments", id),
    onSuccess: () => { refresh(); toast.success(t("deleted")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const check = useMutation({
    mutationFn: ({ id, ok }: { id: string; ok: boolean }) => (ok ? confirmLoan(id) : deleteRow("personal_loans", id)),
    onSuccess: (_, { ok }) => { refresh(); toast.success(t(ok ? "loanConfirmed" : "deleted")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const print = (loan: PersonalLoan, payment?: LoanRepayment) => {
    const p = shop?.profile;
    const summary = loanSummary(loan, repayments, today);
    const ok = printBrowserReceipt({
      title: t(payment ? "repaymentReceipt" : "loanReceipt"), lang,
      storeName: p?.store_name || t("myShop"), logoUrl: shop?.logoUrl,
      contact: [...(p?.receipt_header?.trim() ? p.receipt_header.trim().split("\n") : []), ...(p?.address ?? "").split("\n").map((l) => l.trim()), p?.phone, p?.tin ? `${t("tin")}: ${p.tin}` : null].filter((v): v is string => Boolean(v)),
      lines: [`${t("borrower")}: ${loan.borrower_name}`, `${t("date")}: ${payment?.paid_on || loan.lent_on}`, `${t("loanReceipt")}: ${loan.id}`, ...(payment ? [t(payment.method as ReceiveMethod), payment.note || ""] : [loan.note || ""])].filter(Boolean),
      rows: [
        { label: t("totalLent"), value: formatMoney(summary.lent, lang) },
        ...(payment ? [{ label: t("payment"), value: formatMoney(Number(payment.amount), lang) }] : []),
        { label: t("paidBack"), value: formatMoney(summary.paid, lang) },
        { label: t("currentBalance"), value: formatMoney(summary.balance, lang) },
      ], footer: p?.receipt_footer || t("receiptThanks"),
    });
    if (!ok) toast.error(t("printBlocked"));
  };
  return <div className="space-y-5">
    <PageHeader title={t("loans")} action={<Button disabled={role === "viewer"} variant="hero" onClick={() => setNewLoan(true)}><Plus />{t("addLoan")}</Button>} />
    <p className="text-sm text-muted-foreground">{t("cashLoanHint")}</p>
    <dl className="grid gap-4 border-y py-4 sm:grid-cols-3">
      {(["totalLent", "paidBack", "outstandingDebt"] as const).map((key, index) => <div key={key}><dt className="text-sm text-muted-foreground">{t(key)}</dt><dd className="mt-1 text-xl font-bold"><Money value={summaries.filter((s) => !s.loan.needs_check).reduce((sum, s) => sum + (index === 0 ? s.lent : index === 1 ? s.paid : s.balance), 0)} /></dd></div>)}
    </dl>
    <div className="relative max-w-lg"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label={t("searchLoans")} placeholder={t("searchLoans")} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
    <div className="flex flex-wrap gap-2">{(["all", "unpaid", "partial", "overdue", "repaid"] as const).map((s) => <Button key={s} size="sm" variant={filter === s ? "secondary" : "ghost"} aria-pressed={filter === s} onClick={() => setFilter(s)}>{t(s === "all" ? "allLoans" : `loan_${s}`)}</Button>)}</div>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {summaries.filter((s) => (filter === "all" || filter === s.status) && `${s.loan.borrower_name} ${s.loan.phone || ""}`.toLowerCase().includes(search.toLowerCase())).map((s) => <article key={s.loan.id} className="min-w-0 rounded-lg border bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h2 className="break-words text-lg font-bold">{s.loan.borrower_name}</h2><p className="text-sm text-muted-foreground">{s.loan.phone}</p></div><span className={s.status === "overdue" ? "text-sm font-semibold text-loss" : s.status === "repaid" ? "text-sm font-semibold text-profit" : "text-sm font-semibold text-muted-foreground"}>{t(`loan_${s.status}`)}</span></div>
        <dl className="mt-4 grid gap-2 sm:grid-cols-3">{([['totalLent', s.lent], ['paidBack', s.paid], ['balance', s.balance]] as const).map(([key, value]) => <div key={key}><dt className="text-xs text-muted-foreground">{t(key)}</dt><dd className="font-bold"><Money value={value} /></dd></div>)}</dl>
        <p className="mt-3 text-xs text-muted-foreground">{t("lentOn")}: {s.loan.lent_on}{s.loan.due_on ? ` · ${t("dueOn")}: ${s.loan.due_on}` : ''}</p>
        {s.loan.note ? <p className="mt-2 break-words text-sm">{s.loan.note}</p> : null}
        {s.loan.needs_check ? <div className="mt-3 rounded-lg bg-credit/20 p-3"><p className="font-semibold">{t("checkWaiting")}</p><p className="text-sm">{t("loanCheckHint")}</p>
          {role === "owner" ? <div className="mt-2 flex flex-wrap gap-2"><Button disabled={check.isPending} onClick={() => check.mutate({ id: s.loan.id, ok: true })}><Check />{t("loanGiven")}</Button><Button variant="outline" disabled={check.isPending} onClick={() => { if (window.confirm(t("loanDeleteAsk").replace("{a}", formatMoney(s.lent, lang)).replace("{n}", s.loan.borrower_name))) check.mutate({ id: s.loan.id, ok: false }); }}><Trash2 />{t("loanNotGiven")}</Button></div> : null}</div> : null}
        <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={s.balance <= 0 || s.loan.needs_check} onClick={() => setTarget(s.loan)}><Plus />{t("recordPayment")}</Button><Button size="sm" variant="ghost" onClick={() => print(s.loan)}><Printer />{t("printReceipt")}</Button></div>
        <details className="mt-4 border-t pt-3"><summary className="cursor-pointer text-sm font-semibold">{t("history")} ({repayments.filter((r) => r.loan_id === s.loan.id).length})</summary>
          <ul className="divide-y">{repayments.filter((r) => r.loan_id === s.loan.id).map((r) => <li key={r.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><span className="text-xs text-muted-foreground">{r.paid_on}</span><div><MethodBadge method={r.method} /> <Money value={Number(r.amount)} className="font-semibold" /></div></div><div className="flex"><Button size="icon" variant="ghost" aria-label={t("printReceipt")} title={t("printReceipt")} onClick={() => print(s.loan, r)}><Printer /></Button><Button size="icon" variant="ghost" aria-label={t("delete")} title={t("delete")} disabled={del.isPending} onClick={() => window.confirm(t("confirmDelete")) && del.mutate(r.id)}><Trash2 /></Button></div></div>{r.note ? <p className="mt-1 break-words text-xs text-muted-foreground">{r.note}</p> : null}</li>)}</ul>
        </details>
      </article>)}
    </div>
    {summaries.filter((s) => (filter === "all" || filter === s.status) && `${s.loan.borrower_name} ${s.loan.phone || ""}`.toLowerCase().includes(search.toLowerCase())).length === 0 ? <p className="py-8 text-center text-muted-foreground">{t("noLoans")}</p> : null}
    {newLoan ? <LoanDialog onClose={() => setNewLoan(false)} onSaved={refresh} /> : null}
    {target ? <RepaymentDialog loan={target} balance={loanSummary(target, repayments, today).balance} onClose={() => setTarget(null)} onSaved={refresh} /> : null}
  </div>;
}

function LoanDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n(); const { role } = getRouteApi('/_authenticated').useRouteContext();
  const {data:customers=[]}=useQuery(customersQuery()); const [customerId,setCustomerId]=useState("");
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO()); const [due, setDue] = useState(() => addDays(todayISO(), 30)); const [dueTouched, setDueTouched] = useState(false); const [note, setNote] = useState(''); const [accountId, setAccountId] = useState('');
  const save = useMutation({ mutationFn: async () => {
    const { error } = await supabase.from('personal_loans').insert({ customer_id:customerId||null, borrower_name: name.trim(), phone: phone.trim() || null, amount: Number(amount), lent_on: date, due_on: due || null, note: note.trim() || null, account_id: accountId || null }); if (error) throw error;
  }, onSuccess: () => { onSaved(); onClose(); toast.success(t(role === 'owner' ? 'loanSaved' : 'loanSavedCheck')); }, onError: (e) => toast.error(explainError(e, t)) });
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>{t('addLoan')}</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (due && due < date) { toast.error(t('invalidLoanDate')); return; } if (name.trim() && Number(amount) > 0) save.mutate(); }}>
    <Select value={customerId||"none"} onValueChange={(v)=>{setCustomerId(v==="none"?"":v);const c=customers.find((c)=>c.id===v);if(c){setName(c.name);setPhone(c.phone??"");}}}><SelectTrigger aria-label={t("customer")}><SelectValue/></SelectTrigger><SelectContent><SelectItem value="none">{t("borrower")}</SelectItem>{customers.filter((c)=>!c.archived).map((c)=><SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
    <Field id="loan-name" label={t('borrower')}><Input id="loan-name" required value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <Field id="loan-phone" label={t('phone')}><Input id="loan-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
    <Field id="loan-amount" label={t('amount')}><Input id="loan-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
    <div className="grid gap-3 sm:grid-cols-2"><Field id="loan-date" label={t('lentOn')}><Input id="loan-date" type="date" required value={date} onChange={(e) => { setDate(e.target.value); if (!dueTouched && e.target.value) setDue(addDays(e.target.value, 30)); }} /></Field><Field id="loan-due" label={t('dueOn')}><Input id="loan-due" type="date" min={date} value={due} onChange={(e) => { setDueTouched(true); setDue(e.target.value); }} /></Field></div>
    <AccountPicker id="loan-account" value={accountId} onChange={setAccountId} label={t("loanFromAccount")} />
    <Field id="loan-note" label={t('note')}><Input id="loan-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    <DialogFooter><Button type="button" variant="outline" onClick={onClose}>{t('cancel')}</Button><Button type="submit" disabled={save.isPending}>{t(save.isPending ? 'loading' : 'save')}</Button></DialogFooter>
  </form></DialogContent></Dialog>;
}

function RepaymentDialog({ loan, balance, onClose, onSaved }: { loan: PersonalLoan; balance: number; onClose: () => void; onSaved: () => void }) {
  const methods = useMethods(RECEIVE_METHODS);
  const { t } = useI18n(); const [amount, setAmount] = useState(''); const [date, setDate] = useState(todayISO()); const [method, setMethod] = useState<ReceiveMethod>(() => methods[0] ?? 'cash'); const [note, setNote] = useState(''); const [accountId, setAccountId] = useState('');
  const save = useMutation({ mutationFn: async () => { const { error } = await supabase.from('loan_repayments').insert({ loan_id: loan.id, amount: Number(amount), paid_on: date, method, note: note.trim() || null, account_id: accountId || null }); if (error) throw error; }, onSuccess: () => { onSaved(); onClose(); toast.success(t('paymentSaved')); }, onError: (e) => toast.error(explainError(e, t)) });
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>{t('recordPayment')} · {loan.borrower_name}</DialogTitle></DialogHeader><p className="text-sm">{t('balance')}: <Money value={balance} /></p><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (Number(amount) > balance) { toast.error(t('repaymentTooMuch')); return; } if (date < loan.lent_on) { toast.error(t('invalidLoanDate')); return; } if (Number(amount) > 0) save.mutate(); }}>
    <Field id="repay-amount" label={t('amount')}><Input id="repay-amount" type="number" min="0.01" max={balance} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
    <Field id="repay-date" label={t('date')}><Input id="repay-date" type="date" required min={loan.lent_on} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
    <div className="space-y-2"><Label>{t('paymentMethod')}</Label><div className="flex flex-wrap gap-2">{methods.map((m) => <Button key={m} type="button" variant={method === m ? 'secondary' : 'outline'} aria-pressed={method === m} onClick={() => { setMethod(m); setAccountId(''); }}>{t(m)}</Button>)}</div></div>
    <AccountPicker id="repay-account" kind={method} value={accountId} onChange={setAccountId} label={t("loanToAccount")} />
    <Field id="repay-note" label={t('note')}><Input id="repay-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    <DialogFooter><Button type="button" variant="outline" onClick={onClose}>{t('cancel')}</Button><Button type="submit" disabled={save.isPending}>{t(save.isPending ? 'loading' : 'save')}</Button></DialogFooter>
  </form></DialogContent></Dialog>;
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
