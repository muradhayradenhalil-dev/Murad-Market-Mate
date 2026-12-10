import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { RECEIVE_METHODS, type ReceiveMethod } from "@/lib/finance";
import { formatMoney, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { AccountPicker } from "./AccountPicker";
import { MethodPicker } from "./MethodBadge";

export function PaymentDialog({
  customer,
  balance,
  onOpenChange,
}: {
  customer: { id: string; name: string } | null;
  balance: number;
  onOpenChange: (o: boolean) => void;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<ReceiveMethod>("cash");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState("");

  useEffect(() => {
    if (customer) {
      setAmount(balance > 0 ? String(balance) : "");
      setMethod("cash");
      setDate(todayISO());
      setNote("");
      setAccountId("");
    }
  }, [customer, balance]);

  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!customer || !(value > 0)) throw new Error(t("amountRequired"));
      const { error } = await supabase.from("debt_payments").insert({
        customer_id: customer.id,
        amount: value,
        method,
        paid_on: date,
        note: note.trim() || null,
        account_id: method === "telebirr" || method === "bank" ? accountId || null : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("paymentSaved"));
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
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
            save.mutate();
          }}
        >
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
