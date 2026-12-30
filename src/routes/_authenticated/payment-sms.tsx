import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, ClipboardPaste, HandCoins, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { MethodPicker } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { ReceivePaymentDialog } from "@/components/shop/ReceivePaymentDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errorKey, explainError } from "@/lib/errors";
import { roundTo } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { matchSms, parsePaymentSms, smsWindow, type SmsCandidate, type SmsMethod } from "@/lib/payment-sms";
import { confirmPaymentSms, customersQuery, moneyAccountsQuery, paymentSmsQuery, paymentsRangeQuery, salesRangeQuery, undoPaymentSms } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/payment-sms")({
  head: () => ({
    meta: [
      { title: "Payment SMS — Murad Market Mate" },
      { name: "description", content: "Paste a Telebirr or bank SMS to confirm the matching sale or customer payment." },
      { property: "og:title", content: "Payment SMS — Murad Market Mate" },
      { property: "og:description", content: "Paste a Telebirr or bank SMS to confirm the matching sale or customer payment." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PaymentSmsPage,
});

const card = "rounded-3xl border bg-card p-5 shadow-soft";
type Form = { method: SmsMethod; amount: string; reference: string; sender: string; date: string };

function PaymentSmsPage() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { role, permissions } = Route.useRouteContext();
  const [text, setText] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [outgoing, setOutgoing] = useState(false);
  const [tail, setTail] = useState("");
  const [paying, setPaying] = useState(false);
  const today = todayISO();
  const date = form?.date || today;
  const range = smsWindow(date);
  const matched = useQuery(paymentSmsQuery());
  const sales = useQuery({ ...salesRangeQuery(range.from, range.to), enabled: !!form });
  const payments = useQuery({ ...paymentsRangeQuery(range.from, range.to), enabled: !!form });
  const customers = useQuery(customersQuery());
  const accounts = useQuery(moneyAccountsQuery());

  function read(value: string) {
    setText(value);
    if (!value.trim()) { setForm(null); setOutgoing(false); return; }
    const p = parsePaymentSms(value);
    setOutgoing(p.direction === "out");
    setTail(p.accountTail);
    setForm({ method: p.method, amount: p.amount == null ? "" : String(p.amount), reference: p.reference, sender: p.sender, date: p.date && p.date <= today ? p.date : p.date ? "" : today });
  }
  async function paste() {
    try {
      read(await navigator.clipboard.readText());
    } catch {
      toast.info(t("smsPasteByHand"));
    }
  }

  const amount = roundTo(Number(form?.amount) || 0, 2);
  const reference = (form?.reference ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const already = matched.data?.find((m) => m.reference === reference);
  const loading = matched.isPending || sales.isPending || payments.isPending || customers.isPending;
  const failed = matched.error ?? sales.error ?? payments.error ?? customers.error;
  const found = useMemo(() => {
    if (!form?.date || !(amount > 0) || loading) return [];
    const names = new Map((customers.data ?? []).map((c) => [c.id, c.name]));
    return matchSms({ method: form.method, amount, date: form.date }, sales.data ?? [], payments.data ?? [], (id) => names.get(id) ?? null, matched.data ?? []);
  }, [form, amount, loading, customers.data, sales.data, payments.data, matched.data]);
  // The account in the message helps the owner pick the right one when saving a new payment.
  const accountId = form ? accounts.data?.filter((a) => a.kind === form.method && (form.method === "telebirr" || (tail && a.name.replace(/\D/g, "").endsWith(tail)))) : undefined;

  const done = () => {
    toast.success(t("smsConfirmed"));
    setText(""); setForm(null);
    qc.invalidateQueries({ queryKey: ["payment_sms"] });
  };
  const fail = (e: unknown) => toast.error(errorKey(e) === "errDuplicate" ? t("smsUsed") : explainError(e, t));
  const confirm = useMutation({
    mutationFn: (link: { sale_id?: string; debt_payment_id?: string }) => {
      if (!form || reference.length < 6) throw new Error(t("smsNeedReference"));
      return confirmPaymentSms({ method: form.method, amount, reference, sender: form.sender.trim() || null, received_on: form.date, ...link });
    },
    onSuccess: done,
    onError: fail,
  });
  const undo = useMutation({
    mutationFn: undoPaymentSms,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["payment_sms"] }),
    onError: fail,
  });
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const canWrite = role !== "viewer";
  const ready = !!form?.date && amount > 0 && reference.length >= 6 && !already && !outgoing;

  return (
    <div className="mx-auto max-w-3xl space-y-5 text-base">
      <Button asChild variant="ghost" className="-ml-3 mb-0"><Link to="/accounts"><ArrowLeft /> {t("accounts")}</Link></Button>
      <PageHeader title={t("paymentSms")} subtitle={t("paymentSmsSub")} />
      <section className={card}>
        <Label htmlFor="sms-text" className="text-base">{t("smsPasteLabel")}</Label>
        <Textarea id="sms-text" rows={5} maxLength={2000} className="mt-2 text-base" placeholder={t("smsPasteHint")} value={text} onChange={(e) => read(e.target.value)} />
        <Button type="button" variant="outline" className="mt-3" onClick={paste}><ClipboardPaste /> {t("smsPaste")}</Button>
      </section>

      {form ? (
        <section className={`${card} space-y-4`}>
          <h2 className="text-lg font-bold">{t("smsRead")}</h2>
          {outgoing ? <p role="alert" className="rounded-2xl bg-credit/20 p-4">{t("smsOutgoing")}</p> : null}
          <MethodPicker value={form.method} onChange={(m) => set({ method: m })} options={["telebirr", "bank"] as SmsMethod[]} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="sms-amount" label={t("amount")}><Input id="sms-amount" type="number" inputMode="decimal" min="0" step="0.01" className="num" value={form.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
            <Field id="sms-date" label={t("date")}><Input id="sms-date" type="date" max={today} value={form.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          </div>
          <Field id="sms-ref" label={t("smsReference")}><Input id="sms-ref" className="num uppercase" value={form.reference} maxLength={40} onChange={(e) => set({ reference: e.target.value })} /></Field>
          <Field id="sms-sender" label={t("smsSender")}><Input id="sms-sender" value={form.sender} maxLength={120} onChange={(e) => set({ sender: e.target.value })} /></Field>
          {already ? (
            <p role="alert" className="rounded-2xl border border-destructive/50 bg-destructive/10 p-4 font-semibold text-destructive">{t("smsUsed")} ({formatDate(already.received_on, lang)})</p>
          ) : outgoing ? null : !ready ? (
            <p role="status" className="text-muted-foreground">{t("smsFillIn")}</p>
          ) : failed ? (
            <p role="alert" className="text-destructive">{explainError(failed, t)}</p>
          ) : loading ? (
            <p className="text-muted-foreground">{t("loading")}</p>
          ) : (
            <div className="space-y-3" data-testid="sms-matches">
              <h3 className="font-bold">{found.length ? t("smsFound") : t("smsNotFound")}</h3>
              {found.map((c) => <Candidate key={c.id} c={c} busy={confirm.isPending || !canWrite} onPick={() => confirm.mutate(c.kind === "sale" ? { sale_id: c.id } : { debt_payment_id: c.id })} />)}
              {canWrite ? <Button type="button" variant={found.length ? "outline" : "hero"} className="h-auto min-h-11 w-full whitespace-normal py-2" onClick={() => setPaying(true)}><HandCoins /> {t("smsNewPayment")}</Button> : null}
            </div>
          )}
        </section>
      ) : null}

      <section className={card}>
        <h2 className="text-lg font-bold">{t("smsRecent")}</h2>
        {!matched.data?.length ? <p className="mt-2 text-muted-foreground">{t(matched.isPending ? "loading" : "smsNone")}</p> : (
          <ul className="mt-2 divide-y" data-testid="sms-recent">
            {matched.data.slice(0, 30).map((m) => (
              <li key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3">
                <CheckCircle2 className="size-5 text-primary" aria-hidden />
                <span className="min-w-0">
                  <span className="block font-semibold"><Money value={m.amount} /> · {t(m.sale_id ? "smsSale" : "smsCustomerPayment")}</span>
                  <span className="block break-words text-sm text-muted-foreground">{formatDate(m.received_on, lang)} · {m.reference}{m.sender ? ` · ${m.sender}` : ""}</span>
                </span>
                {permissions.delete_records ? <Button type="button" size="icon" variant="ghost" aria-label={t("smsUndo")} disabled={undo.isPending} onClick={() => window.confirm(t("smsUndoConfirm")) && undo.mutate(m.id)}><Undo2 /></Button> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ReceivePaymentDialog
        open={paying}
        onOpenChange={setPaying}
        prefill={form ? { amount, method: form.method, date: form.date, note: `SMS ${reference}`, accountId: accountId?.length === 1 ? accountId[0]!.id : "" } : undefined}
        onSaved={(id, saved) => {
          if (saved.method === form?.method && roundTo(saved.amount, 2) === amount) confirm.mutate({ debt_payment_id: id });
          else toast.warning(t("smsPaymentDiffers"));
        }}
      />
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function Candidate({ c, busy, onPick }: { c: SmsCandidate; busy: boolean; onPick: () => void }) {
  const { t, lang } = useI18n();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border p-3">
      <span className="min-w-0">
        <span className="block font-semibold">{t(c.kind === "sale" ? "smsSale" : "smsCustomerPayment")} · <Money value={c.amount} /></span>
        <span className="block break-words text-sm text-muted-foreground">{formatDate(c.date, lang)}{c.customer ? ` · ${c.customer}` : ""}</span>
      </span>
      <Button type="button" variant="hero" disabled={busy} onClick={onPick}>{t("smsThisOne")}</Button>
    </div>
  );
}
