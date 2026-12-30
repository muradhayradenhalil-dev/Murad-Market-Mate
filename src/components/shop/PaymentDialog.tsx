import { useServerFn } from "@tanstack/react-start";
import { notifyPayment } from "@/lib/alerts.functions";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RECEIVE_METHODS, type CustomerDebtItem, type ReceiveMethod } from "@/lib/finance";
import { recordDebtPayment } from "@/lib/shop-data";
import { Money } from "./Money";
import { formatMoney, todayISO } from "@/lib/format";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { AccountPicker } from "./AccountPicker";
import { ProofPicker } from "./PaymentProof";
import { attachProof, canHaveProof } from "@/lib/payment-proof";
import { supabase } from "@/integrations/supabase/client";
import { MethodPicker } from "./MethodBadge";

/** Values to start from, such as the ones read from a payment SMS. */
export type PaymentPrefill = { amount: number; method: ReceiveMethod; date: string; note: string; accountId: string };

export function PaymentDialog({
  customer,
  balance,
  items = [],
  onOpenChange,
  prefill,
  onSaved,
}: {
  customer: { id: string; name: string } | null;
  balance: number;
  /** The customer's debt items; unpaid ones can be ticked to cross them off. */
  items?: CustomerDebtItem[];
  onOpenChange: (o: boolean) => void;
  prefill?: PaymentPrefill | undefined;
  onSaved?: ((id: string, saved: { amount: number; method: ReceiveMethod }) => void) | undefined;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<ReceiveMethod>("cash");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState("");
  const [mode, setMode] = useState<"total" | "items">("total");
  const [picked, setPicked] = useState<string[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const open = items.filter((i) => i.remaining > 0 && i.saleId !== "balance-correction");
  const pickedSum = Math.round(open.filter((i) => picked.includes(i.itemId)).reduce((s, i) => s + i.remaining, 0) * 100) / 100;
  function toggle(id: string) {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(next);
    const sum = Math.round(open.filter((i) => next.includes(i.itemId)).reduce((s, i) => s + i.remaining, 0) * 100) / 100;
    setAmount(sum > 0 ? String(sum) : "");
  }
  /** Ticked items, oldest first, each paid as far as the amount reaches. */
  function allocationsFor(value: number) {
    if (mode !== "items") return [];
    let left = value;
    const out: { item_id: string; amount: number }[] = [];
    for (const i of open) {
      if (!picked.includes(i.itemId) || left <= 0.004) continue;
      const part = Math.round(Math.min(left, i.remaining) * 100) / 100;
      out.push({ item_id: i.itemId, amount: part });
      left = Math.round((left - part) * 100) / 100;
    }
    return out;
  }

  useEffect(() => {
    if (customer) {
      setAmount(prefill ? String(prefill.amount) : balance > 0 ? String(balance) : "");
      setMethod(prefill?.method ?? "cash");
      setDate(prefill?.date ?? todayISO());
      setNote(prefill?.note ?? "");
      setAccountId(prefill?.accountId ?? "");
      setMode("total");
      setPicked([]);
      setPhoto(null);
    }
    // The starting values are read once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer, balance]);

  /** A payment above the balance is unusual enough to be a typing mistake, so it is asked about once. */
  const overpays = () => Number(amount) > Math.max(balance, 0) + 0.004;
  const announce = useServerFn(notifyPayment);
  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!customer || !(value > 0)) throw new Error(t("amountRequired"));
      if (mode === "items" && picked.length === 0) throw new Error(t("payChooseHint"));
      const id = await recordDebtPayment({
        customer_id: customer.id,
        amount: value,
        method,
        paid_on: date,
        note: note.trim() || null,
        account_id: method === "telebirr" || method === "bank" ? accountId || null : null,
        allocations: allocationsFor(value),
      });
      onSaved?.(id, { amount: value, method });
      // Tells the owner when staff take a payment; a failed alert never affects the saved payment.
      void announce({ data: { paymentId: id } }).catch(() => undefined);
      if (!photo || !canHaveProof(method)) return true;
      // The payment is already saved; a failed photo must not look like a failed payment.
      try {
        const { data, error } = await supabase.from("debt_payments").select("id, user_id").eq("id", id).single();
        if (error) throw error;
        await attachProof(data, photo);
        return true;
      } catch {
        return false;
      }
    },
    onSuccess: (photoOk) => {
      if (photoOk) toast.success(t("paymentSaved"));
      else toast.warning(t("proofFailedAfterSave"));
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <Dialog open={!!customer} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("recordPayment")}</DialogTitle>
          <DialogDescription>
            {customer?.name} · {t("owes")} {formatMoney(balance, lang)}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (overpays() && !window.confirm(t("overpayConfirm").replace("{a}", formatMoney(Number(amount), lang)).replace("{b}", formatMoney(Math.max(balance, 0), lang)))) return;
            save.mutate();
          }}
        >
          {open.length > 0 ? (
            <div className="space-y-2">
              <div role="radiogroup" aria-label={t("recordPayment")} className="grid grid-cols-2 gap-2">
                {(["total", "items"] as const).map((m) => (
                  <Button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    variant={mode === m ? "default" : "outline"}
                    onClick={() => {
                      setMode(m);
                      setPicked([]);
                      setAmount(m === "total" && balance > 0 ? String(balance) : "");
                    }}
                  >
                    {t(m === "total" ? "payAgainstTotal" : "payChooseItems")}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t(mode === "total" ? "payOldestHint" : "payChooseHint")}</p>
              {mode === "items" ? (
                <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border bg-card p-2">
                  {open.map((i) => (
                    <li key={i.itemId}>
                      <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-1 py-1.5 text-sm has-[:checked]:bg-secondary">
                        <input type="checkbox" className="size-5" checked={picked.includes(i.itemId)} onChange={() => toggle(i.itemId)} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{i.itemName}</span>
                          <span className="block text-xs text-muted-foreground">{i.date}</span>
                        </span>
                        <Money value={i.remaining} className="font-semibold" />
                      </label>
                    </li>
                  ))}
                </ul>
              ) : null}
              {mode === "items" && picked.length > 0 ? (
                <p className="text-sm font-semibold">
                  {t("total")}: <Money value={pickedSum} />
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">{t("amount")}</Label>
            <Input
              id="pay-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="num text-lg"
              required
            />
          </div>
          <div className="space-y-2">
            <Label>{t("paidWith")}</Label>
            <MethodPicker value={method} onChange={setMethod} options={RECEIVE_METHODS} />
          </div>
          {(method === "telebirr" || method === "bank") && <AccountPicker id="pay-account" kind={method} label={t("saleAccount")} value={accountId} onChange={setAccountId} />}
          {canHaveProof(method) ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <ProofPicker label={t(photo ? "proofReplace" : "proofAdd")} onPick={setPhoto} />
                {photo ? (
                  <span className="text-sm font-semibold text-profit" data-testid="proof-chosen">
                    {t("proofChosen")}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">{t("proofHint")}</p>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pay-date">{t("date")}</Label>
              <Input id="pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-note">{t("note")}</Label>
              <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>
              {save.isPending ? t("loading") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
