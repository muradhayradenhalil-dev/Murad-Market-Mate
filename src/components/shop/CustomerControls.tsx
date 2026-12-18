import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { deleteRow, type Customer } from "@/lib/shop-data";
import { CustomerDialog } from "./CustomerDialog";

export function CustomerControls({ customer, onRemoved }: { customer: Customer; onRemoved?: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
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
      if (sales.data?.length || payments.data?.length) {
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
