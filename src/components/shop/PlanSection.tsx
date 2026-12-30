import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Save, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { creditOutlook, creditReadingsQuery, noteCredits } from "@/lib/credit-notes";
import { errorKey, explainError } from "@/lib/errors";
import { formatDate, formatBirr, shopDateISO, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { decidePlanPayment, myPlanQuery, planPaymentsQuery, planSettingsQuery, planShopsQuery, planState, savePlanSettings, submitPlanPayment, type MyPlan, type PlanPayment, type PlanSettings } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { MethodPicker } from "./MethodBadge";
import { Money } from "./Money";

const card = "rounded-2xl border bg-card p-4 shadow-soft";

export function PlanSection() {
  const { t } = useI18n();
  const plan = useQuery(myPlanQuery());
  const settings = useQuery(planSettingsQuery());
  const payments = useQuery(planPaymentsQuery());
  const error = plan.error ?? settings.error ?? payments.error;
  if (error) return <p role="alert" className={cn(card, "text-destructive")}>{explainError(error, t)}</p>;
  if (!plan.data || !settings.data || !payments.data) return <p className={cn(card, "text-muted-foreground")}>{t("loading")}</p>;
  return plan.data.is_admin
    ? <PlanAdmin settings={settings.data} payments={payments.data} />
    : <ShopPlan plan={plan.data} settings={settings.data} payments={payments.data} />;
}

function PaymentLine({ p, shop }: { p: PlanPayment; shop?: string | undefined }) {
  const { t, lang } = useI18n();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0">
        {shop ? <p className="break-words font-bold">{shop}</p> : null}
        <p className="font-semibold"><Money value={p.amount} /> · {p.months} {t("planMonths").toLowerCase()}</p>
        <p className="break-words text-sm text-muted-foreground">{formatDate(shopDateISO(new Date(p.created_at)), lang)} · {t(p.method === "bank" ? "bank" : "telebirr")} · <span className="num">{p.reference}</span></p>
        {p.paid_until ? <p className="text-sm">{t("planPaid").replace("{d}", formatDate(p.paid_until, lang))}</p> : null}
      </div>
      <span className={cn("rounded-full px-2.5 py-1 text-sm font-semibold", p.status === "approved" ? "bg-primary/12 text-primary" : p.status === "declined" ? "bg-destructive/12 text-destructive" : "bg-credit/25")}>{t(`plan_${p.status}` as "plan_pending")}</span>
    </div>
  );
}

function ShopPlan({ plan, settings, payments }: { plan: MyPlan; settings: PlanSettings; payments: PlanPayment[] }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const s = planState(plan, todayISO());
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState<"telebirr" | "bank">(settings.telebirr_number ? "telebirr" : "bank");
  const [reference, setReference] = useState("");
  const targets = (["telebirr", "bank"] as const).filter((m) => (m === "telebirr" ? settings.telebirr_number : settings.bank_account));
  const send = useMutation({
    mutationFn: () => submitPlanPayment(months, method, reference),
    onSuccess: () => { toast.success(t("planSent")); setReference(""); qc.invalidateQueries({ queryKey: ["plan"] }); },
    onError: (e) => toast.error(errorKey(e) === "errDuplicate" ? t("planUsedReference") : explainError(e, t)),
  });
  return (
    <>
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">{t("planBasic")}</h2>
          <p><Money value={settings.monthly_price} className="text-xl font-extrabold text-primary" /> {t("planPerMonth")}</p>
        </div>
        {s.ends ? <p className={cn("mt-2 font-semibold", !s.active && "text-loss")}>{t(!s.active ? "planEnded" : s.kind === "paid" ? "planPaid" : "planTrial").replace("{d}", formatDate(s.ends, lang))}</p> : null}
        {!s.active ? <p className="mt-1 text-sm text-muted-foreground">{t("planNoBlock")}</p> : null}
      </section>
      <section className={card}>
        <h2 className="text-lg font-bold">{t("planPayTitle")}</h2>
        {plan.waiting > 0 ? <p role="status" className="mt-2">{t("planWaiting")}</p> : targets.length === 0 ? <p className="mt-2">{t("planNoDetails")}</p> : (
          <form className="mt-3 space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="plan-months">{t("planMonths")}</Label>
              <select id="plan-months" value={months} onChange={(e) => setMonths(Number(e.target.value))} className="h-11 w-full rounded-md border border-input bg-background px-3 text-base">
                {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <p className="flex items-baseline justify-between gap-3 font-semibold">{t("planToPay")} <Money value={settings.monthly_price * months} className="text-2xl font-extrabold" /></p>
            <MethodPicker all value={method} onChange={setMethod} options={[...targets]} />
            <div className="rounded-xl bg-muted p-3">
              <p className="text-sm text-muted-foreground">{t("planPayTo")}</p>
              <p className="num select-all break-words text-lg font-bold">{method === "telebirr" ? settings.telebirr_number : settings.bank_account}</p>
              {settings.payee_name ? <p className="break-words">{settings.payee_name}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-ref">{t("planReference")}</Label>
              <Input id="plan-ref" className="num uppercase" required minLength={6} maxLength={40} pattern="[A-Za-z0-9 ]+" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
            <Button type="submit" variant="hero" size="lg" className="w-full" disabled={send.isPending}><Send /> {t("planSend")}</Button>
          </form>
        )}
      </section>
      <section className={card}>
        <h2 className="text-lg font-bold">{t("planHistory")}</h2>
        {payments.length === 0 ? <p className="mt-2 text-muted-foreground">{t("planNone")}</p> : <ul className="divide-y">{payments.map((p) => <li key={p.id} className="py-3"><PaymentLine p={p} /></li>)}</ul>}
      </section>
    </>
  );
}

function PlanAdmin({ settings, payments }: { settings: PlanSettings; payments: PlanPayment[] }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const shops = useQuery(planShopsQuery());
  const name = (id: string) => { const s = shops.data?.find((x) => x.owner_id === id); return s?.shop_name || s?.email || "—"; };
  const waiting = payments.filter((p) => p.status === "pending");
  const decided = payments.filter((p) => p.status !== "pending").slice(0, 30);
  const decide = useMutation({
    mutationFn: (a: { id: string; approve: boolean }) => decidePlanPayment(a.id, a.approve),
    onSuccess: () => toast.success(t("saved")),
    onError: (e) => toast.error(explainError(e, t)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["plan"] }),
  });
  const today = todayISO();
  return (
    <>
      <section className={card}>
        <h2 className="text-lg font-bold">{t("planAdminWaiting")}</h2>
        {waiting.length === 0 ? <p className="mt-2 text-muted-foreground">{t("planAdminNone")}</p> : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">{t("planCheckFirst")}</p>
            <ul className="divide-y">
              {waiting.map((p) => (
                <li key={p.id} className="space-y-3 py-3">
                  <PaymentLine p={p} shop={name(p.owner_id)} />
                  <div className="flex gap-2">
                    <Button type="button" variant="hero" disabled={decide.isPending} onClick={() => window.confirm(t("planApproveConfirm").replace("{n}", formatBirr(p.amount, lang)).replace("{r}", p.reference)) && decide.mutate({ id: p.id, approve: true })}><Check /> {t("planApprove")}</Button>
                    <Button type="button" variant="outline" disabled={decide.isPending} onClick={() => window.confirm(t("planDeclineConfirm")) && decide.mutate({ id: p.id, approve: false })}><X /> {t("planDecline")}</Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <CreditNotes />
      <PlanDetails settings={settings} />
      <section className={card}>
        <h2 className="text-lg font-bold">{t("planShops")}</h2>
        {!shops.data?.length ? <p className="mt-2 text-muted-foreground">{shops.error ? explainError(shops.error, t) : t(shops.isPending ? "loading" : "planNoShops")}</p> : (
          <ul className="divide-y">
            {shops.data.map((s) => {
              const st = planState({ is_admin: false, trial_ends: s.trial_ends, paid_until: s.paid_until, waiting: 0 }, today);
              return (
                <li key={s.owner_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3">
                  <span className="min-w-0"><span className="block break-words font-semibold">{s.shop_name || "—"}</span><span className="block break-all text-sm text-muted-foreground">{s.email}</span></span>
                  <span className={cn("text-right text-sm font-semibold", !st.active && "text-loss")}>{!st.active || !st.ends ? t("planUnpaid") : t(st.kind === "paid" ? "planPaid" : "planTrial").replace("{d}", formatDate(st.ends, lang))}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {decided.length ? <section className={card}><h2 className="text-lg font-bold">{t("planHistory")}</h2><ul className="divide-y">{decided.map((p) => <li key={p.id} className="py-3"><PaymentLine p={p} shop={name(p.owner_id)} /></li>)}</ul></section> : null}
    </>
  );
}

/** Lovable's balance cannot be read by the app, so the app owner notes it and the app works out the days left. */
function CreditNotes() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const notes = useQuery(creditReadingsQuery());
  const [credits, setCredits] = useState("");
  const o = creditOutlook(notes.data ?? []);
  const save = useMutation({
    mutationFn: () => noteCredits(Number(credits)),
    onSuccess: () => { toast.success(t("saved")); setCredits(""); qc.invalidateQueries({ queryKey: ["credit_readings"] }); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <section className={card} data-testid="credit-notes">
      <h2 className="text-lg font-bold">{t("creditTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("creditHint")}</p>
      {o ? <p className="mt-2 font-semibold">{t("creditLast").replace("{n}", String(o.left)).replace("{d}", formatDate(shopDateISO(new Date(o.readAt)), lang))}{o.daysLeft != null ? ` · ${t("creditDays").replace("{d}", String(o.daysLeft))}` : ""}</p> : null}
      <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="min-w-0 flex-1 space-y-1.5"><Label htmlFor="credits-left">{t("creditField")}</Label><Input id="credits-left" type="number" inputMode="decimal" min="0" step="any" required value={credits} onChange={(e) => setCredits(e.target.value)} className="num" /></div>
        <Button type="submit" variant="hero" disabled={save.isPending}><Save /> {t("save")}</Button>
      </form>
      <p className="mt-3 text-sm text-muted-foreground">{t("creditAlertTip")}</p>
    </section>
  );
}

function PlanDetails({ settings }: { settings: PlanSettings }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const start = () => ({ payee_name: settings.payee_name ?? "", telebirr_number: settings.telebirr_number ?? "", bank_account: settings.bank_account ?? "", monthly_price: String(settings.monthly_price), trial_days: String(settings.trial_days) });
  const [f, setF] = useState(start);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setF(start()), [settings]);
  const save = useMutation({
    mutationFn: () => savePlanSettings({ payee_name: f.payee_name.trim() || null, telebirr_number: f.telebirr_number.trim() || null, bank_account: f.bank_account.trim() || null, monthly_price: Number(f.monthly_price), trial_days: Number(f.trial_days) }),
    onSuccess: () => { toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["plan"] }); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const field = (k: keyof typeof f, label: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="space-y-1.5"><Label htmlFor={`pd-${k}`}>{label}</Label><Input id={`pd-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></div>
  );
  return (
    <section className={card}>
      <h2 className="text-lg font-bold">{t("planDetails")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("planDetailsHint")}</p>
      <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {field("payee_name", t("planPayee"), { maxLength: 120 })}
        {field("telebirr_number", t("planTelebirr"), { maxLength: 60, inputMode: "tel" })}
        {field("bank_account", t("planBank"), { maxLength: 120 })}
        <div className="grid grid-cols-2 items-end gap-3">
          {field("monthly_price", t("planPrice"), { type: "number", min: "1", step: "0.01", required: true })}
          {field("trial_days", t("planTrialDays"), { type: "number", min: "0", max: "365", step: "1", required: true })}
        </div>
        <Button type="submit" variant="hero" disabled={save.isPending}><Save /> {t("save")}</Button>
      </form>
    </section>
  );
}
