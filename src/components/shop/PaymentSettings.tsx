import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { statementAccountLines } from "@/lib/customer-statements";
import { explainError } from "@/lib/errors";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { moneyAccountsQuery, paymentSmsQuery, saveShopProfile, shopProfileQuery, updateAccountDetails, type MoneyAccountRow as Account } from "@/lib/shop-data";
import { AccountForm } from "./AccountForm";
import { methodIcon, methodLabelKey } from "./MethodBadge";
import { SaveBar } from "./SaveBar";

const card = "rounded-2xl border bg-card p-4 shadow-soft";

type Row = { nickname: string; number: string; show: boolean };
/** Only bank and Telebirr accounts can receive a customer's payment, so only these are printed. */
const onStatements = (a: Account) => a.kind === "bank" || a.kind === "telebirr";

export function PaymentSettings() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: accounts } = useQuery(moneyAccountsQuery());
  const { data: shop } = useQuery(shopProfileQuery());
  const { data: sms } = useQuery(paymentSmsQuery());
  const unmatched = (sms ?? []).filter((m) => !m.sale_id && !m.debt_payment_id).length;
  const [edits, setEdits] = useState<Record<string, Partial<Row>>>({});
  const [chosen, setChosen] = useState<string[] | null>(null);
  const savedMethods: string[] = shop?.profile?.payment_methods ?? PAYMENT_METHODS;
  const methods = shop ? chosen ?? savedMethods : null;
  const row = (a: Account): Row => ({ nickname: a.nickname ?? "", number: a.number, show: a.show_on_statement, ...edits[a.id] });
  const edit = (a: Account, patch: Partial<Row>) => setEdits({ ...edits, [a.id]: { ...edits[a.id], ...patch } });
  const changed = (accounts ?? []).filter((a) => { const r = row(a); return r.nickname.trim() !== (a.nickname ?? "") || r.number.trim() !== a.number || r.show !== a.show_on_statement; });
  const save = useMutation({
    mutationFn: async () => {
      for (const a of changed) {
        const r = row(a);
        if (!r.number.trim()) throw new Error(t("accountNumberRequired"));
        await updateAccountDetails(a.id, { nickname: r.nickname.trim() || null, name: r.number.trim(), show_on_statement: r.show });
      }
      if (methods) await saveShopProfile({ payment_methods: PAYMENT_METHODS.filter((m) => methods.includes(m)) });
    },
    onSuccess: async () => {
      await Promise.all(["money_accounts", "shop_profile", "statement_accounts"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      setEdits({});
      setChosen(null);
      toast.success(t("saved"));
    },
    // What was typed stays on the page, so a failed save can be tried again.
    onError: (e) => { toast.error(explainError(e, t)); void qc.invalidateQueries({ queryKey: ["money_accounts"] }); },
  });
  if (!accounts || !methods) return <p className="text-muted-foreground">{t("loading")}</p>;
  const lines = statementAccountLines(accounts.filter((a) => onStatements(a) && row(a).show).map((a) => ({ kind: a.kind, nickname: row(a).nickname, number: row(a).number })));
  const dirty = changed.length > 0 || PAYMENT_METHODS.some((m) => methods.includes(m) !== savedMethods.includes(m));
  const toggle = (m: PaymentMethod, on: boolean) => {
    const next = on ? [...methods, m] : methods.filter((x) => x !== m);
    if (next.some((x) => x !== "credit")) setChosen(next);
    else toast.error(t("methodsKeepOne"));
  };
  return (
    <>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <section className={card}>
          <h2 className="text-lg font-bold">{t("accountsTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("nicknameHint")}</p>
          {accounts.length === 0 ? <p className="mt-3 text-muted-foreground">{t("noAccounts")}</p> : (
            <ul className="mt-2 divide-y">
              {accounts.map((a) => (
                <li key={a.id} className="space-y-3 py-4">
                  <p className="font-bold">{t(`kind_${a.kind}` as DictKey)}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor={`nick-${a.id}`}>{t("nickname")}</Label><Input id={`nick-${a.id}`} maxLength={60} placeholder={t(a.kind === "telebirr" ? "nicknameTelebirr" : "nicknameBank")} value={row(a).nickname} onChange={(e) => edit(a, { nickname: e.target.value })} /></div>
                    <div className="space-y-1.5"><Label htmlFor={`num-${a.id}`}>{t(onStatements(a) ? "accountNumber" : "accountName")}</Label><Input id={`num-${a.id}`} className="num" required maxLength={60} value={row(a).number} onChange={(e) => edit(a, { number: e.target.value })} /></div>
                  </div>
                  {onStatements(a) ? (
                    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">{t("printOnStatements")}
                      <Switch aria-label={`${t("printOnStatements")}: ${row(a).number}`} checked={row(a).show} onCheckedChange={(show) => edit(a, { show })} />
                    </label>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={card}>
          <h2 className="text-lg font-bold">{t("methodsTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("methodsHint")}</p>
          <ul className="mt-2 divide-y">
            {PAYMENT_METHODS.map((m) => {
              const Icon = methodIcon[m];
              return (
                <li key={m}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
                    <Icon className="size-5 text-primary" aria-hidden /><span className="flex-1">{t(methodLabelKey[m])}</span>
                    <Switch aria-label={t(methodLabelKey[m])} checked={methods.includes(m)} onCheckedChange={(on) => toggle(m, on)} />
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={card} data-testid="statement-accounts">
          <h2 className="text-lg font-bold">{t("paymentDetails")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("paymentDetailsHint")}</p>
          {lines.length ? <ul lang="am" className="mt-3 space-y-1 rounded-xl border bg-background p-3">{lines.map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul> : <p className="mt-3 font-semibold">{t("noStatementAccounts")}</p>}
        </section>
        <SaveBar dirty={dirty} busy={save.isPending} />
      </form>
      <Link to="/payment-sms" className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4 shadow-soft hover:bg-muted">
        <MessageSquareText className="size-6 text-primary" aria-hidden />
        <span className="min-w-0"><span className="block font-semibold">{t("paymentSms")}</span><span className="block text-sm text-muted-foreground">{unmatched ? t("unmatchedCount").replace("{n}", String(unmatched)) : t("paymentSmsSub")}</span></span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <details className={card}>
        <summary className="cursor-pointer text-lg font-bold">{t("addAccount")}</summary>
        <div className="mt-3"><AccountForm /></div>
      </details>
    </>
  );
}
