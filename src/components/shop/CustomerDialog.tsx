import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { createCustomer, updateCustomer, type Customer } from "@/lib/shop-data";

export function CustomerDialog({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (o: boolean) => void; customer?: Customer }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [limit, setLimit] = useState("");
  const [due, setDue] = useState("");

  useEffect(() => {
    if (open) {
      setName(customer?.name ?? "");
      setPhone(customer?.phone ?? "");
      setNote(customer?.note ?? "");
      setLimit(customer?.credit_limit ? String(customer.credit_limit) : "");
      setDue(customer?.credit_due_on ?? "");
    }
  }, [open, customer]);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      const fields = { name: name.trim(), phone: phone.trim() || null, note: note.trim() || null, credit_limit: Number(limit) > 0 ? Number(limit) : null, credit_due_on: due || null };
      if (customer) await updateCustomer(customer.id, fields);
      else await createCustomer(fields);
    },
    onSuccess: () => {
      toast.success(t(customer ? "saved" : "customerSaved"));
      qc.invalidateQueries({ queryKey: ["customers"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t(customer ? "editCustomer" : "addCustomer")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="c-name">{t("name")}</Label>
            <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-phone">{t("phone")}</Label>
            <Input id="c-phone" type="tel" inputMode="tel" placeholder="09…" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-note">{t("note")}</Label>
            <Input id="c-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-limit">{t("creditLimit")}</Label>
            <Input id="c-limit" type="number" inputMode="decimal" min="0" step="any" className="num" value={limit} onChange={(e) => setLimit(e.target.value)} />
          </div>
          <div className="space-y-1.5"><Label htmlFor="c-due">{t("creditDueDate")}</Label><Input id="c-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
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
