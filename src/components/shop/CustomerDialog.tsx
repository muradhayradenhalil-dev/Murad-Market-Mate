import { getRouteApi } from "@tanstack/react-router";
import { canSetLimits } from "@/lib/roles";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { normalizePhone, validPhone } from "@/lib/phone";
import { createCustomer, updateCustomer, type Customer } from "@/lib/shop-data";

export function CustomerDialog({
  open,
  onOpenChange,
  customer,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customer?: Customer;
}) {
  const { t } = useI18n();
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [title, setTitle] = useState("");
  const [limit, setLimit] = useState("");
  const [due, setDue] = useState("");
  const [instAmount, setInstAmount] = useState("");
  const [instFreq, setInstFreq] = useState("weekly");
  const [instStart, setInstStart] = useState("");

  useEffect(() => {
    if (open) {
      setName(customer?.name ?? "");
      setPhone(customer?.phone ?? "");
      setNote(customer?.note ?? "");
      setTitle(customer?.title ?? "");
      setLimit(customer?.credit_limit ? String(customer.credit_limit) : "");
      setDue(customer?.credit_due_on ?? "");
      setInstAmount(customer?.installment_amount ? String(customer.installment_amount) : "");
      setInstFreq(customer?.installment_frequency ?? "weekly");
      setInstStart(customer?.installment_start ?? "");
    }
  }, [open, customer]);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      if (phone !== (customer?.phone ?? "") && !validPhone(phone)) throw new Error(t("phoneInvalid"));
      const fields = {
        name: name.trim(),
        title: title || null,
        phone: normalizePhone(phone),
        note: note.trim() || null,
        credit_limit: limit.trim() ? Math.max(0, Number(limit)) : null,
        credit_due_on: due || null,
        ...(Number(instAmount) > 0
          ? {
              installment_amount: Number(instAmount),
              installment_frequency: instFreq,
              installment_start: instStart || todayISO(),
            }
          : { installment_amount: null, installment_frequency: null, installment_start: null }),
      };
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
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {t(customer ? "editCustomer" : "addCustomer")}
          </DialogTitle>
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
          <TitlePicker value={title} onChange={setTitle} />
          <div className="space-y-1.5">
            <Label htmlFor="c-phone">{t("phone")}</Label>
            <Input
              id="c-phone"
              type="tel"
              inputMode="tel"
              placeholder="+251…"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setPhone(normalizePhone(phone) ?? "")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-note">{t("note")}</Label>
            <Input id="c-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {canSetLimits(role) ? <div className="space-y-1.5">
            <Label htmlFor="c-limit">{t("creditLimit")}</Label>
            <Input
              id="c-limit"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              className="num"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </div> : null}
          <div className="space-y-1.5">
            <Label htmlFor="c-due">{t("creditDueDate")}</Label>
            <Input id="c-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <fieldset className="space-y-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">{t("repaymentPlan")}</legend>
            <div className="space-y-1.5">
              <Label htmlFor="c-inst">{t("installmentAmount")}</Label>
              <Input
                id="c-inst"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                className="num"
                value={instAmount}
                onChange={(e) => setInstAmount(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="c-inst-freq">{t("installmentFrequency")}</Label>
                <select
                  id="c-inst-freq"
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  value={instFreq}
                  onChange={(e) => setInstFreq(e.target.value)}
                >
                  <option value="weekly">{t("freq_weekly")}</option>
                  <option value="biweekly">{t("freq_biweekly")}</option>
                  <option value="monthly">{t("freq_monthly")}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-inst-start">{t("installmentStart")}</Label>
                <Input
                  id="c-inst-start"
                  type="date"
                  value={instStart}
                  onChange={(e) => setInstStart(e.target.value)}
                />
              </div>
            </div>
          </fieldset>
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

export function TitlePicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("customerTitle")} className="space-y-1.5">
      <p className="text-sm font-medium">{t("customerTitle")}</p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["ato", "አቶ"],
            ["weyzero", "ወይዘሮ"],
            ["", t("noTitle")],
          ] as const
        ).map(([v, label]) => (
          <Button
            key={v}
            type="button"
            size="sm"
            variant={value === v ? "default" : "outline"}
            aria-pressed={value === v}
            disabled={disabled}
            onClick={() => onChange(v)}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
