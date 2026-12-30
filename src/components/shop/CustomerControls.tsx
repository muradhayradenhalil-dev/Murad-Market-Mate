import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Archive, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { canSetLimits } from "@/lib/roles";
import { deleteRow, type Customer } from "@/lib/shop-data";
import { CustomerDialog } from "./CustomerDialog";

export function CustomerControls({ customer, balance, onRemoved }: { customer: Customer; balance: number; onRemoved?: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { role, permissions } = getRouteApi("/_authenticated").useRouteContext();
  const [editing, setEditing] = useState(false);
  const [newBalance, setNewBalance] = useState(String(balance));
  useEffect(() => setNewBalance(String(balance)), [balance]);
  const correct = useMutation({ mutationFn: async () => { const value = Number(newBalance); if (!Number.isFinite(value) || !newBalance.trim()) throw new Error(t("amountRequired")); const { error } = await supabase.rpc("set_customer_credit_balance", { p_customer_id: customer.id, p_balance: value }); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries(); toast.success(t("saved")); }, onError: (e) => toast.error(explainError(e, t)) });
  const remove = useMutation({
    mutationFn: async () => {
      if (customer.archived) {
        const { error } = await supabase.from("customers").update({ archived: false }).eq("id", customer.id);
        if (error) throw error;
        return;
      }
      const [sales, payments] = await Promise.all([
        supabase.from("sales").select("id").eq("customer_id", customer.id).limit(1),
        supabase.from("debt_payments").select("id").eq("customer_id", customer.id).limit(1),
      ]);
      if (sales.error || payments.error) throw sales.error || payments.error;
      if (sales.data?.length || payments.data?.length || Number(customer.balance_adjustment) !== 0 || customer.balance_adjusted_on !== null) {
        const { error } = await supabase.from("customers").update({ archived: true }).eq("id", customer.id);
        if (error) throw error;
      } else await deleteRow("customers", customer.id);
    },
    onSuccess: () => { qc.invalidateQueries(); toast.success(t("saved")); onRemoved?.(); },
    onError: (e) => toast.error(e.message || t("somethingWrong")),
  });
  return <>
    <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil /> {t("editCustomer")}</Button>
    <Button type="button" variant="outline" size="sm" disabled={remove.isPending} onClick={() => (customer.archived || window.confirm(t("archiveHint"))) && remove.mutate()}>
      {customer.archived ? <RotateCcw /> : <Archive />} {t(customer.archived ? "restoreCustomer" : "archiveCustomer")}
    </Button>
    {permissions.record_credit && canSetLimits(role) ? <form className="w-full rounded-lg border bg-card p-3" onSubmit={(e) => { e.preventDefault(); if (window.confirm(t("balanceCorrectionHint"))) correct.mutate(); }}>
      <Label htmlFor={`balance-${customer.id}`}>{t("newCreditBalance")}</Label>
      <div className="mt-1 flex gap-2"><Input id={`balance-${customer.id}`} type="number" step="any" inputMode="decimal" value={newBalance} onChange={(e) => setNewBalance(e.target.value)} required /><Button type="submit" disabled={correct.isPending}>{t("setBalance")}</Button></div>
      <p className="mt-1 text-xs text-muted-foreground">{t("balanceCorrectionHint")}</p>
    </form> : null}
    <CustomerDialog customer={customer} open={editing} onOpenChange={setEditing} />
  </>;
}

export function DeleteCreditSale({ saleId }: { saleId: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteRow("sales", saleId),
    onSuccess: () => { qc.invalidateQueries(); toast.success(t("deleted")); },
    onError: (e) => toast.error(e.message || t("somethingWrong")),
  });
  return <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={remove.isPending} onClick={() => window.confirm(t("deleteCreditHint")) && remove.mutate()}><Trash2 /> {t("deleteCreditSale")}</Button>;
}
