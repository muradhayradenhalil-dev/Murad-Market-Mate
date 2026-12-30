import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, MessageSquareText, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { explainError } from "@/lib/errors";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { moneyAccountsQuery, paymentSmsQuery, saveShopProfile, setAccountNickname, shopProfileQuery } from "@/lib/shop-data";
import { AccountForm } from "./AccountForm";
import { methodIcon, methodLabelKey } from "./MethodBadge";

const card = "rounded-2xl border bg-card p-4 shadow-soft";

export function PaymentSettings() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: accounts } = useQuery(moneyAccountsQuery());
  const { data: shop } = useQuery(shopProfileQuery());
  const { data: sms } = useQuery(paymentSmsQuery());
  const unmatched = (sms ?? []).filter((m) => !m.sale_id && !m.debt_payment_id).length;
  const [names, setNames] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<string[] | null>(null);
  const [details, setDetails] = useState("");
  useEffect(() => {
    if (!shop || methods) return;
    setMethods(shop.profile?.payment_methods ?? PAYMENT_METHODS);
    setDetails(shop.profile?.statement_payment_details ?? "");
  }, [shop, methods]);
  const save = useMutation({
    mutationFn: async () => {
      for (const a of accounts ?? []) {
        const next = names[a.id];
        if (next !== undefined && next.trim() !== (a.nickname ?? "")) await setAccountNickname(a.id, next.trim() || null);
      }
      await saveShopProfile({ payment_methods: PAYMENT_METHODS.filter((m) => methods?.includes(m)), statement_payment_details: details.trim() || null });
    },
    onSuccess: () => toast.success(t("saved")),
    onError: (e) => toast.error(explainError(e, t)),
    onSettled: () => { setNames({}); qc.invalidateQueries({ queryKey: ["money_accounts"] }); qc.invalidateQueries({ queryKey: ["shop_profile"] }); },
  });
  if (!accounts || !methods) return <p className="text-muted-foreground">{t("loading")}</p>;
  const toggle = (m: PaymentMethod, on: boolean) => {
    const next = on ? [...methods, m] : methods.filter((x) => x !== m);
    if (next.some((x) => x !== "credit")) setMethods(next);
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
                <li key={a.id} className="space-y-1.5 py-3">
                  <Label htmlFor={`nick-${a.id}`} className="flex justify-between gap-3"><span className="num break-all text-base font-bold">{a.number}</span><span className="text-muted-foreground">{t(`kind_${a.kind}` as DictKey)}</span></Label>
                  <Input id={`nick-${a.id}`} maxLength={60} placeholder={t(a.kind === "telebirr" ? "nicknameTelebirr" : "nicknameBank")} value={names[a.id] ?? a.nickname ?? ""} onChange={(e) => setNames({ ...names, [a.id]: e.target.value })} />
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
        <section className={card}>
          <Label htmlFor="pay-details" className="text-lg font-bold">{t("paymentDetails")}</Label>
          <Textarea id="pay-details" lang="am" rows={3} maxLength={600} className="mt-2 text-base" value={details} onChange={(e) => setDetails(e.target.value)} />
          <p className="mt-1 text-sm text-muted-foreground">{t("paymentDetailsHint")}</p>
        </section>
        <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={save.isPending}><Save /> {save.isPending ? t("loading") : t("save")}</Button>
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
