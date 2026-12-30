import { getRouteApi } from "@tanstack/react-router";
import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { submitEntry } from "@/lib/outbox";
import { EXPENSE_CATEGORIES, fixedExpenseDue, RECEIVE_METHODS, type ReceiveMethod } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { moneyAccountsQuery } from "@/lib/shop-data";
import { AccountPicker } from "./AccountPicker";
import { catName } from "./ExpenseDialog";
import { MethodPicker } from "./MethodBadge";
import { Money } from "./Money";

const FREQS = ["daily", "weekly", "monthly"] as const;
const selectCls = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function FixedExpensesSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const [open, setOpen] = useState(false);
  const today = todayISO();
  const { data: items = [] } = useQuery({
    queryKey: ["fixed_expenses"],
    queryFn: async () => {
      const { data, error } = await supabase.from("fixed_expenses").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const { data: accounts = [] } = useQuery(moneyAccountsQuery());

  const record = useMutation({
    networkMode: "always",
    mutationFn: async (f: (typeof items)[number]) => {
      const r = await submitEntry({ kind: "expense", id: crypto.randomUUID(), userId: user.id, createdAt: new Date().toISOString(), input: {
          expense_date: today, category: f.category, description: f.name, amount: Number(f.amount), method: f.method, account_id: f.account_id, fixed_expense_id: f.id,
        } });
        return r.status;
    },
    onSuccess: (state) => { if (state === "waiting") toast(t("keptOnPhone")); else toast.success(t("expenseSaved")); qc.invalidateQueries(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("fixed_expenses").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixed_expenses"] }),
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <section className="mt-5 rounded-2xl border bg-card p-4 shadow-soft">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{t("fixedExpenses")}</h2>
          <p className="text-xs text-muted-foreground">{t("fixedExpensesHint")}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus /> {t("addExpense")}</Button>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("noFixedExpenses")}</p>
      ) : (
        <ul className="mt-3 divide-y">
          {items.map((f) => {
            const d = fixedExpenseDue(f.last_recorded_on, f.frequency, today);
            const acc = accounts.find((a) => a.id === f.account_id);
            return (
              <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{f.name} · <Money value={Number(f.amount)} /></p>
                  <p className="truncate text-xs text-muted-foreground">
                    {catName(t, f.category)} · {t(`freq_${f.frequency}` as DictKey)} · {acc?.name ?? t("noWalletLink")} ·{" "}
                    <span className={d.due ? "font-semibold text-destructive" : ""}>{d.due ? t("dueNow") : `${t("nextDue")} ${d.next}`}</span>
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant={d.due ? "hero" : "outline"} disabled={record.isPending} onClick={() => record.mutate(f)}>{t("recordNow")}</Button>
                  <Button size="icon" variant="ghost" aria-label={t("delete")} onClick={() => window.confirm(t("confirmDelete")) && del.mutate(f.id)}><Trash2 className="size-4" /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <FixedExpenseDialog open={open} onOpenChange={setOpen} />
    </section>
  );
}

function FixedExpenseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("rent");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<string>("monthly");
  const [method, setMethod] = useState<ReceiveMethod>("cash");
  const [accountId, setAccountId] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const { error } = await supabase.from("fixed_expenses").insert({
        name: name.trim() || catName(t, category), category, amount: value, frequency, method, account_id: accountId || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fixed_expenses"] });
      setName(""); setAmount(""); setAccountId("");
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="font-display text-xl">{t("fixedExpenses")}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="fx-name">{t("description")}</Label>
            <Input id="fx-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="fx-cat">{t("category")}</Label>
              <select id="fx-cat" className={selectCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{catName(t, c)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fx-amt">{t("amount")}</Label>
              <Input id="fx-amt" type="number" inputMode="decimal" min="0" step="any" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fx-freq">{t("frequency")}</Label>
              <select id="fx-freq" className={selectCls} value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                {FREQS.map((f) => <option key={f} value={f}>{t(`freq_${f}` as DictKey)}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t("paidWith")}</Label>
            <MethodPicker value={method} onChange={setMethod} options={RECEIVE_METHODS} />
          </div>
          <AccountPicker id="fx-account" value={accountId} onChange={setAccountId} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
