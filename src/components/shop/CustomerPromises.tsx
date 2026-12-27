import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { promiseStatus, type PaymentLike, type PromiseStatus } from "@/lib/finance";
import { addDays, formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { addPromise, deleteRow, promisesQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

const TONE: Record<PromiseStatus, string> = {
  upcoming: "border-border bg-secondary",
  dueToday: "border-credit bg-credit/30",
  kept: "border-profit bg-profit/15 text-profit",
  keptLate: "border-profit bg-profit/15 text-profit",
  missed: "border-destructive bg-destructive/15 text-destructive",
};

/** Promises to pay for one customer: record one, see whether each was kept or missed. */
export function CustomerPromises({ customerId, payments, canAdd }: { customerId: string; payments: PaymentLike[]; canAdd: boolean }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const today = todayISO();
  const { data: all = [] } = useQuery(promisesQuery());
  const mine = all.filter((p) => p.customer_id === customerId).sort((a, z) => (z.promised_on + z.id).localeCompare(a.promised_on + a.id));
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(addDays(today, 3));
  const [note, setNote] = useState("");
  const add = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      await addPromise({ customer_id: customerId, amount: value, promised_on: date, made_on: today, note: note.trim() || null });
    },
    onSuccess: () => {
      toast.success(t("promiseSaved"));
      setAmount("");
      setNote("");
      qc.invalidateQueries({ queryKey: ["payment_promises"] });
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteRow("payment_promises", id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["payment_promises"] }),
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <section aria-label={t("promises")} className="mt-5">
      <h3 className="font-semibold">{t("promises")}</h3>
      {canAdd ? (
        <form
          className="mt-2 grid grid-cols-2 gap-2 rounded-lg border bg-card p-3 md:grid-cols-[1fr_1fr_2fr_auto] md:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="promise-amount">{t("promiseAmount")}</Label>
            <Input id="promise-amount" type="number" inputMode="decimal" min="0" step="any" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="promise-date">{t("promiseDate")}</Label>
            <Input id="promise-date" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="col-span-2 space-y-1 md:col-span-1">
            <Label htmlFor="promise-note">{t("note")}</Label>
            <Input id="promise-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button type="submit" className="col-span-2 md:col-span-1" disabled={add.isPending}>
            {t("promiseAdd")}
          </Button>
        </form>
      ) : null}
      {mine.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{t("noPromises")}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {mine.map((p) => {
            const s = promiseStatus(p, payments, today);
            return (
              <li key={p.id} data-status={s.status} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border bg-card p-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold">
                    <Money value={Number(p.amount)} /> · {formatDate(p.promised_on, lang)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <Money value={s.paid} /> {t("paidSoFar")}
                    {p.note ? ` · ${p.note}` : ""} · {t("recordedBy")}: {p.recorded_by_name || t("ownerLabel")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-bold", TONE[s.status])}>{t(`promise_${s.status}`)}</span>
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t("delete")} disabled={remove.isPending} onClick={() => window.confirm(t("confirmDelete")) && remove.mutate(p.id)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
