import { getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, CircleEllipsis, Home, Landmark, Lightbulb, Package, Phone, Plus, Trash2, Users, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { coveredDays, EXPENSE_CATEGORIES, EXPENSE_COVERS, type ExpenseCategory, type ExpenseCovers, type ReceiveMethod } from "@/lib/finance";
import { formatMoney, todayISO } from "@/lib/format";
import { translate, useI18n, type DictKey } from "@/lib/i18n";
import { attachProof } from "@/lib/payment-proof";
import { recurringRulesQuery } from "@/lib/recurring-payments";
import { moneyAccountsQuery, saveShopProfile, shopProfileQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { useAccountName } from "./AccountTitle";
import { ProofPicker } from "./PaymentProof";

const known = (c: string): c is ExpenseCategory => (EXPENSE_CATEGORIES as readonly string[]).includes(c);
/** The app's own categories are translated; the owner's are shown as typed. */
export const catName = (t: (k: DictKey) => string, c: string) => (known(c) ? t(`cat_${c}`) : c);
const ICON: Record<ExpenseCategory, LucideIcon> = { rent: Home, utilities: Lightbulb, salaries: Users, transport: Bus, supplies: Package, tax: Landmark, phone: Phone, other: CircleEllipsis };
export const expenseIcon = (c: string) => ICON[c as ExpenseCategory] ?? CircleEllipsis;

/** Big category buttons: the first of the three steps, tap, type, save. */
export function CategoryTiles({ value, onPick }: { value?: string | null; onPick: (c: string) => void }) {
  const { t } = useI18n();
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  const { data: shop } = useQuery(shopProfileQuery());
  const [managing, setManaging] = useState(false);
  const own = shop?.profile?.expense_categories ?? [];
  return (
    <div role="group" aria-label={t("category")} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {[...EXPENSE_CATEGORIES, ...own].map((c) => {
        const Icon = expenseIcon(c);
        return (
          <button key={c} type="button" aria-pressed={value === undefined ? undefined : value === c} onClick={() => onPick(c)} className={cn("flex min-h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-center text-sm font-semibold leading-tight", value === c ? "border-primary bg-primary text-primary-foreground" : "bg-card active:bg-muted")}>
            <Icon className="size-6 shrink-0" aria-hidden /><span className="w-full [overflow-wrap:anywhere]">{catName(t, c)}</span>
          </button>
        );
      })}
      {role === "owner" && shop ? <button type="button" onClick={() => setManaging(true)} className="flex min-h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed px-1 py-2 text-center text-sm font-semibold leading-tight text-primary"><Plus className="size-6" aria-hidden />{t("ownCategory")}</button> : null}
      {managing ? <OwnCategories own={own} onClose={() => setManaging(false)} onAdded={(c) => { setManaging(false); onPick(c); }} /> : null}
    </div>
  );
}

/** The owner's own categories: add one, or take one off the list. Expenses already saved keep their category. */
function OwnCategories({ own, onClose, onAdded }: { own: string[]; onClose: () => void; onAdded: (c: string) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const save = useMutation({
    mutationFn: async (v: { list: string[]; added?: string }) => { await saveShopProfile({ expense_categories: v.list }); return v.added; },
    onSuccess: async (added) => { await qc.invalidateQueries({ queryKey: ["shop_profile"] }); toast.success(t("saved")); if (added) onAdded(added); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  function add() {
    const c = name.trim().replace(/\s+/g, " ");
    if (!c) return;
    const taken = [...own, ...EXPENSE_CATEGORIES, ...EXPENSE_CATEGORIES.flatMap((k) => [translate("en", `cat_${k}`), translate("am", `cat_${k}`)])];
    if (taken.some((x) => x.toLowerCase() === c.toLowerCase())) { toast.error(t("categoryExists")); return; }
    if (own.length >= 30) { toast.error(t("categoryLimit")); return; }
    save.mutate({ list: [...own, c], added: c });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("ownCategory")}</DialogTitle><DialogDescription>{t("ownCategoryHint")}</DialogDescription></DialogHeader>
        {/* Rendered over another form: Enter here must not save the expense behind it. */}
        <div className="space-y-1.5"><Label htmlFor="own-cat">{t("name")}</Label><Input id="own-cat" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /></div>
        <Button type="button" variant="hero" disabled={!name.trim() || save.isPending} onClick={add}>{t("save")}</Button>
        {own.length ? <ul className="divide-y rounded-xl border px-3">{own.map((c) => <li key={c} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1"><span className="break-words">{c}</span><Button type="button" variant="ghost" size="icon" aria-label={`${t("delete")} ${c}`} disabled={save.isPending} onClick={() => window.confirm(t("categoryRemoveConfirm")) && save.mutate({ list: own.filter((x) => x !== c) })}><Trash2 /></Button></li>)}</ul> : null}
      </DialogContent>
    </Dialog>
  );
}

export type ExpensePreset = { category: string; covers?: ExpenseCovers; amount?: number; description?: string; date?: string };

type PaidFrom = { method: ReceiveMethod; accountId: string | null; label?: string };
const CASH: PaidFrom = { method: "cash", accountId: null };

export function ExpenseDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: ExpensePreset | null }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const amountRef = useRef<HTMLInputElement>(null);
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paid, setPaid] = useState(CASH);
  const [covers, setCovers] = useState<ExpenseCovers>("daily");
  const accName = useAccountName();
  const { data: accounts = [] } = useQuery({ ...moneyAccountsQuery(), enabled: open });
  const { data: rules = [] } = useQuery({ ...recurringRulesQuery(), enabled: open });
  const coversFor = (c: string) => (EXPENSE_COVERS.find((f) => f === rules.find((r) => r.kind === "expense" && r.category === c)?.frequency) ?? "daily");
  // Without a saved bank or Telebirr account the method alone can still be chosen.
  const choices: PaidFrom[] = [CASH, ...accounts.map((a) => ({ method: (a.kind === "telebirr" ? "telebirr" : a.kind === "cash" ? "cash" : "bank") as ReceiveMethod, accountId: a.id, label: accName(a) })), ...(["telebirr", "bank"] as const).filter((m) => !accounts.some((a) => a.kind === m)).map((m) => ({ method: m, accountId: null, label: t(m) }))];
  const pick = (c: string) => { setCategory(c); setCovers(coversFor(c)); amountRef.current?.focus(); };
  const [photo, setPhoto] = useState<File | null>(null);

  useEffect(() => {
    if (open) {
      setDate(preset?.date ?? todayISO());
      setCategory(preset?.category ?? null);
      setDescription(preset?.description ?? "");
      setAmount(preset?.amount ? String(preset.amount) : "");
      setPaid(CASH);
      setCovers(preset?.covers ?? (preset ? coversFor(preset.category) : "daily"));
      setPhoto(null);
    }
  }, [open, preset]);

  const save = useMutation({
    mutationFn: async () => {
      if (!category) throw new Error(t("chooseCategory"));
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const { data, error } = await supabase.from("expenses").insert({
        expense_date: date,
        category,
        description: description.trim() || null,
        amount: value,
        method: paid.method,
        account_id: paid.accountId,
        spread_days: coveredDays(date, covers),
      }).select("id, user_id").single();
      if (error) throw error;
      // The expense is saved either way; a failed photo can be added again from the list.
      return photo ? await attachProof({ ...data, kind: "expense" }, photo).then(() => true, () => false) : true;
    },
    onSuccess: (photoOk) => {
      if (photoOk) toast.success(t("expenseSaved")); else toast.warning(t("expensePhotoFailed"));
      void qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto" onOpenAutoFocus={(e) => { if (preset) { e.preventDefault(); amountRef.current?.focus(); } }}>
        <DialogHeader>
          <DialogTitle>{t("addExpense")}</DialogTitle>
          <DialogDescription>{t("expenseSteps")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <CategoryTiles value={category} onPick={pick} />
          <div className="space-y-1.5">
            <Label htmlFor="e-amount">{t("amount")}</Label>
            <Input ref={amountRef} id="e-amount" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="num h-14 text-2xl font-bold" required />
          </div>
          <div className="space-y-1.5">
            <p id="e-from" className="text-sm font-medium">{t("paidFrom")}</p>
            <div role="group" aria-labelledby="e-from" className="flex flex-wrap gap-2">
              {choices.map((c) => { const on = c.method === paid.method && c.accountId === paid.accountId; return <Button key={`${c.method}-${c.accountId}`} type="button" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => setPaid(c)}>{c.label ?? t("cash")}</Button>; })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5"><Label htmlFor="e-date">{t("date")}</Label><Input id="e-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
            <div className="min-w-0 space-y-1.5"><Label htmlFor="e-covers">{t("covers")}</Label>
              <select id="e-covers" className="h-9 w-full rounded-md border border-input bg-background px-2 text-base" value={covers} onChange={(e) => setCovers(e.target.value as ExpenseCovers)}>{EXPENSE_COVERS.map((c) => <option key={c} value={c}>{t(`covers_${c}`)}</option>)}</select></div>
          </div>
          {covers !== "daily" ? <p className="text-sm text-muted-foreground">{t("coversHint")}{Number(amount) > 0 && date ? <> <strong className="num">{formatMoney(Number(amount) / coveredDays(date, covers), lang)}</strong> {t("perDay")}</> : null}</p> : null}
          <div className="space-y-1.5"><Label htmlFor="e-desc">{t("description")}</Label><Input id="e-desc" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <ProofPicker label={photo ? photo.name : t("proofAdd")} disabled={save.isPending} onPick={setPhoto} />
          <div className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-background px-6 py-3"><Button type="submit" variant="hero" size="lg" className="h-14 w-full text-lg" disabled={save.isPending || !category || !(Number(amount) > 0)}>{save.isPending ? t("loading") : t("save")}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
