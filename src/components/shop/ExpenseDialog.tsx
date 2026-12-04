import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { EXPENSE_CATEGORIES, RECEIVE_METHODS, type ExpenseCategory, type ReceiveMethod } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { AccountPicker } from "./AccountPicker";
import { MethodPicker } from "./MethodBadge";

export const catKey = (c: string) => `cat_${c}` as DictKey;

export function ExpenseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState<ExpenseCategory>("rent");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<ReceiveMethod>("cash");
  const [accountId, setAccountId] = useState("");

  useEffect(() => {
    if (open) {
      setDate(todayISO());
      setCategory("rent");
      setDescription("");
      setAmount("");
      setMethod("cash");
      setAccountId("");
    }
  }, [open]);

  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const { error } = await supabase.from("expenses").insert({
        expense_date: date,
        category,
        description: description.trim() || null,
        amount: value,
        method,
        account_id: accountId || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("expenseSaved"));
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("addExpense")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t("category")}</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(catKey(c))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-amount">{t("amount")}</Label>
              <Input
                id="e-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="num"
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-desc">{t("description")}</Label>
            <Input id="e-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>{t("paidWith")}</Label>
            <MethodPicker value={method} onChange={setMethod} options={RECEIVE_METHODS} />
          </div>
          <AccountPicker id="e-account" value={accountId} onChange={setAccountId} />
          <div className="space-y-1.5">
            <Label htmlFor="e-date">{t("date")}</Label>
            <Input id="e-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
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
