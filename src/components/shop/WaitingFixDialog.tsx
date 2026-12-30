import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { explainError, explainReason } from "@/lib/errors";
import { coveredDays, RECEIVE_METHODS, roundTo, type ReceiveMethod } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { entryDate, submitEntry, type Entry } from "@/lib/outbox";
import { AccountPicker } from "./AccountPicker";
import { MethodPicker } from "./MethodBadge";

/** Corrects a waiting payment or expense that was refused, then saves it in its old place. */
export function WaitingFixDialog({ entry, onClose }: { entry: Exclude<Entry, { kind: "sale" }>; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [amount, setAmount] = useState(String(entry.input.amount));
  const [date, setDate] = useState(entryDate(entry));
  const [method, setMethod] = useState(entry.input.method as ReceiveMethod);
  const [account, setAccount] = useState(entry.input.account_id ?? "");
  const [note, setNote] = useState((entry.kind === "payment" ? entry.input.note : entry.input.description) ?? "");
  const save = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const value = roundTo(Number(amount), 2);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const common = { amount: value, method, account_id: (method === "cash" && entry.kind === "payment" ? "" : account) || null };
      if (entry.kind === "payment") {
        // Chosen items may be paid by now; the corrected payment settles the oldest debt first.
        return submitEntry({ ...entry, input: { ...entry.input, ...common, paid_on: date, note: note.trim() || null, allocations: [] } }, true);
      }
      const spread = entry.input.spread_days ?? 1;
      const days = date === entry.input.expense_date ? spread : coveredDays(date, spread >= 365 ? "yearly" : spread >= 28 ? "monthly" : spread >= 7 ? "weekly" : "daily");
      return submitEntry({ ...entry, input: { ...entry.input, ...common, expense_date: date, description: note.trim() || null, spread_days: days } }, true);
    },
    onSuccess: (r) => { toast.success(t(r.status === "saved" ? "waitingSavedOne" : "keptOnPhone")); void qc.invalidateQueries(); onClose(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t("waitingFix")}: {t(entry.kind === "payment" ? "type_payment" : "type_expense")}{entry.label ? ` · ${entry.label}` : ""}</DialogTitle><DialogDescription>{explainReason(entry.error ?? "", t)}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="w-amount">{t("amount")}</Label><Input id="w-amount" className="num h-12 text-lg" type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-2"><Label>{t("paidWith")}</Label><MethodPicker all value={method} onChange={(m) => { setMethod(m); setAccount(""); }} options={RECEIVE_METHODS} /></div>
          {method !== "cash" ? <AccountPicker id="w-account" kind={method} label={t("saleAccount")} value={account} onChange={setAccount} /> : null}
          <div className="space-y-1.5"><Label htmlFor="w-date">{t("date")}</Label><Input id="w-date" type="date" max={todayISO()} required value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="w-note">{t(entry.kind === "payment" ? "note" : "description")}</Label><Input id="w-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
