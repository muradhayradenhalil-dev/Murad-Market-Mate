import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CalendarClock, CheckCircle2, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { EXPENSE_CATEGORIES } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { fundingSources, recurringHistoryQuery, recurringRulesQuery, type FundingSource, type RecurringRule } from "@/lib/recurring-payments";
import { equbGroupsQuery, moneyAccountsQuery, shopProfileQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Route as AuthenticatedRoute } from "@/routes/_authenticated/route";
import { catName } from "./ExpenseDialog";
import { Money } from "./Money";

const selectCls = "h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm";

export function RecurringPayments() {
  const { t, lang } = useI18n();
  const { role } = AuthenticatedRoute.useRouteContext();
  const owner = role === "owner";
  const qc = useQueryClient();
  const rules = useQuery(recurringRulesQuery());
  const history = useQuery(recurringHistoryQuery());
  const { data: accounts = [] } = useQuery(moneyAccountsQuery());
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [open, setOpen] = useState(false);
  const action = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<RecurringRule> }) => {
      const { data, error } = await supabase.from("recurring_rules").update(patch).eq("id", id).select("id").single();
      if (error || !data) throw error ?? new Error("Not updated");
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast.error(explainError(e, t)),
  });
  const run = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("run_my_recurring_payments"); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries(); toast.success(t("autoLastRun")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("recurring_rules").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries(); toast.success(t("ruleDeleted")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const removeEvent = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc("delete_recurring_event", { p_event_id: id }); if (error) throw error; },
    onSuccess: () => { void qc.invalidateQueries(); toast.success(t("deleted")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const items = rules.data ?? [];
  const busy = action.isPending || run.isPending || remove.isPending;
  return (
    <section className="my-6 border-y border-border py-5" aria-label={t("recurringManager")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarClock className="size-5 text-primary" />{t("recurringManager")}</h2>
        {owner && <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy || !items.some((r) => r.authorized && r.enabled)} onClick={() => window.confirm(t("runDueConfirm")) && run.mutate()}><Play className="size-4" />{t("runDueRules")}</Button>
          <Button variant="hero" size="sm" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="size-4" />{t("addRule")}</Button>
        </div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span>{t("activeRules")}: <strong className="text-profit">{items.filter((r) => r.enabled && r.authorized).length}</strong></span>
        <span>{t("unauthorizedRule")}: <strong>{items.filter((r) => !r.authorized).length}</strong></span>
        <span>{t("blockedRules")}: <strong className="text-destructive">{items.filter((r) => r.enabled && (r.last_status === "blocked" || r.last_status === "failed")).length}</strong></span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t("allowAutoHint")}</p>
      {rules.isError ? <p className="mt-4 text-sm text-destructive">{t("somethingWrong")}</p> : items.length === 0 ? <p className="py-5 text-sm text-muted-foreground">{rules.isPending ? t("loading") : t("noRecurringRules")}</p> :
        <ul className="mt-3 divide-y">
          {items.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-4">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-x-2 font-semibold"><span className="break-words">{r.name}</span><Money value={Number(r.amount)} /></p>
              <p className="mt-1 text-xs text-muted-foreground">{r.kind === "equb" ? t("equb") : catName(t, r.category)} · {r.every_n > 1 ? `${t("everyInterval")} ${r.every_n} · ` : ""}{t(`freq_${r.frequency}` as DictKey)} · {t("nextDue")} {formatDate(r.next_on, lang)}</p>
              <p className="mt-1 break-words text-xs text-muted-foreground">{fundingSources(r.sources).map((s, i) => `${i + 1}. ${s.account_id ? accounts.find((a) => a.id === s.account_id)?.name ?? t("account") : t("cashUnlinked")}`).join(" → ")}</p>
              <p data-testid="rule-state" className={cn("mt-2 inline-block rounded-full px-2.5 py-0.5 text-sm font-bold", !r.authorized ? "bg-credit/40" : r.last_status === "finished" || !r.enabled ? "bg-muted" : r.last_status === "blocked" || r.last_status === "failed" ? "bg-destructive/15 text-destructive" : "bg-profit/15 text-profit")}>
                {!r.authorized ? t("ruleWaiting") : r.last_status === "finished" ? t("status_finished") : !r.enabled ? t("pausedRule") : r.last_status === "blocked" ? t("ruleNoMoney") : r.last_status === "failed" ? t("status_failed") : t("ruleRunning")}
              </p>
            </div>
            {owner && <div className="flex w-full flex-wrap items-center gap-2">
              <label className="grid min-h-11 min-w-0 flex-1 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                <Switch aria-label={`${t("allowAuto")}: ${r.name}`} checked={r.enabled && r.authorized && r.last_status !== "finished"} disabled={busy || (r.authorized && r.last_status === "finished")} onCheckedChange={(on) => { if (!on) action.mutate({ id: r.id, patch: { enabled: false } }); else if (r.next_on > todayISO() || window.confirm(t("allowAutoConfirm").replace("{d}", formatDate(r.next_on, lang)))) action.mutate({ id: r.id, patch: { enabled: true, authorized: true } }); }} />
                <span className="font-semibold">{t("allowAuto")}</span>
              </label>
              <Button variant="ghost" size="icon" title={t("reviewRule")} aria-label={`${t("edit")} ${r.name}`} onClick={() => { setEditing(r); setOpen(true); }}><Pencil className="size-4" /></Button>
              <Button variant="ghost" size="icon" title={t("delete")} aria-label={`${t("delete")} ${r.name}`} disabled={busy} onClick={() => window.confirm(t("deleteRuleConfirm")) && remove.mutate(r.id)}><Trash2 className="size-4" /></Button>
            </div>}
          </li>)}
        </ul>}
      <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer text-sm font-semibold">{t("recurringHistory")}</summary>
        {history.isError ? <p className="mt-2 text-sm text-destructive">{t("somethingWrong")}</p> : !history.data?.length ? <p className="py-3 text-sm text-muted-foreground">{t("noRecurringHistory")}</p> : <ul className="mt-2 divide-y">
          {history.data.map((e) => <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm"><span className="min-w-0 break-words">{e.rule_name} · {e.due_on} · {e.account_id ? accounts.find((a) => a.id === e.account_id)?.name ?? t("account") : e.method === "cash" ? t("cashUnlinked") : "—"}</span><span className="flex items-center gap-2">{e.status === "recorded" && <CheckCircle2 className="size-3 text-profit" />}<Money value={Number(e.amount)} />{t(`status_${e.status}` as DictKey)}{owner ? <Button type="button" variant="ghost" size="icon" aria-label={`${t("delete")} ${e.rule_name} ${e.due_on}`} disabled={removeEvent.isPending} onClick={() => window.confirm(t(e.expense_id || e.equb_entry_id ? "eventDeleteBoth" : "eventDeleteLine")) && removeEvent.mutate(e.id)}><Trash2 className="size-4" /></Button> : null}</span></li>)}
        </ul>}
      </details>
      {open && <RuleDialog rule={editing} onClose={() => setOpen(false)} />}
    </section>
  );
}

function RuleDialog({ rule, onClose }: { rule: RecurringRule | null; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: accounts = [] } = useQuery(moneyAccountsQuery());
  const { data: groups = [] } = useQuery(equbGroupsQuery());
  const { data: shop } = useQuery(shopProfileQuery());
  const [name, setName] = useState(rule?.name ?? "");
  const [kind, setKind] = useState(rule?.kind ?? "expense");
  const [category, setCategory] = useState(rule?.category ?? "rent");
  const [amount, setAmount] = useState(String(rule?.amount ?? ""));
  const [groupId, setGroupId] = useState(rule?.equb_group_id ?? "");
  const [frequency, setFrequency] = useState(rule?.frequency ?? "monthly");
  const [every, setEvery] = useState(String(rule?.every_n ?? 1));
  const [start, setStart] = useState(rule?.start_on ?? todayISO());
  const [end, setEnd] = useState(rule?.end_on ?? "");
  const [sources, setSources] = useState<FundingSource[]>(rule ? fundingSources(rule.sources) : [{ account_id: null, method: "cash" }]);
  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim() || !(Number(amount) > 0) || !sources.length || (kind === "equb" && !groupId)) throw new Error(t("amountRequired"));
      const fields = { name: name.trim(), kind, category, amount: Number(amount), frequency, every_n: Number(every), start_on: start, end_on: end || null, sources, equb_group_id: kind === "equb" ? groupId : null, authorized: false };
      const result = rule ? await supabase.from("recurring_rules").update(fields).eq("id", rule.id).select("id").single() : await supabase.from("recurring_rules").insert(fields).select("id").single();
      if (result.error) throw result.error;
    },
    onSuccess: () => { qc.invalidateQueries(); toast.success(t("ruleSaved")); onClose(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  function move(i: number, offset: number) {
    const copy = [...sources]; const a = copy[i]; const b = copy[i + offset];
    if (!a || !b) return;
    copy[i] = b; copy[i + offset] = a; setSources(copy);
  }
  return <Dialog open onOpenChange={(o) => { if (!o && !save.isPending) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{rule ? t("edit") : t("addRule")} · {t("recurringManager")}</DialogTitle></DialogHeader>
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="space-y-1.5"><Label htmlFor="rp-name">{t("name")}</Label><Input id="rp-name" required value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label htmlFor="rp-kind">{t("paymentType")}</Label><select id="rp-kind" className={selectCls} value={kind} disabled={!!rule?.fixed_expense_id || !!rule?.equb_group_id} onChange={(e) => setKind(e.target.value)}><option value="expense">{t("expenses")}</option><option value="equb">{t("equb")}</option></select></div><div className="space-y-1.5"><Label htmlFor="rp-amount">{t("amount")}</Label><Input id="rp-amount" required type="number" min="0.01" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></div></div>
      {kind === "equb" ? <div className="space-y-1.5"><Label htmlFor="rp-group">{t("equb")}</Label><select id="rp-group" className={selectCls} required disabled={!!rule?.equb_group_id} value={groupId} onChange={(e) => { const g = groups.find((x) => x.id === e.target.value); setGroupId(e.target.value); if (g) { setAmount(String(g.contribution)); if (!name) setName(g.name); } }}><option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div> : <div className="space-y-1.5"><Label htmlFor="rp-category">{t("category")}</Label><select id="rp-category" className={selectCls} value={category} onChange={(e) => setCategory(e.target.value)}>{[...new Set([...EXPENSE_CATEGORIES, ...(shop?.profile?.expense_categories ?? []), category])].map((c) => <option key={c} value={c}>{catName(t, c)}</option>)}</select></div>}
      <div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label htmlFor="rp-every">{t("everyInterval")}</Label><Input id="rp-every" type="number" required min="1" max="365" step="1" value={every} onChange={(e) => setEvery(e.target.value)} /></div><div className="space-y-1.5"><Label htmlFor="rp-frequency">{t("frequency")}</Label><select id="rp-frequency" className={selectCls} value={frequency} onChange={(e) => setFrequency(e.target.value)}>{["daily", "weekly", "monthly", "yearly"].map((f) => <option key={f} value={f}>{t(`freq_${f}` as DictKey)}</option>)}</select></div></div>
      <div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label htmlFor="rp-start">{t("startDate")}</Label><Input id="rp-start" type="date" required value={start} onChange={(e) => setStart(e.target.value)} /></div><div className="space-y-1.5"><Label htmlFor="rp-end">{t("endDate")}</Label><Input id="rp-end" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></div></div>
      <fieldset className="space-y-2"><legend className="mb-2 text-sm font-semibold">{t("fundingOrder")}</legend>{sources.map((s, i) => <div key={i} className="flex items-center gap-1"><span className="w-5 shrink-0 text-xs text-muted-foreground">{i + 1}.</span><select aria-label={`${t("fundingOrder")} ${i + 1}`} className={selectCls} value={s.account_id ?? ""} onChange={(e) => { const a = accounts.find((x) => x.id === e.target.value); setSources(sources.map((x, j) => j === i ? { account_id: a?.id ?? null, method: a?.kind === "telebirr" ? "telebirr" : a?.kind === "cash" || !a ? "cash" : "bank" } : x)); }}><option value="">{t("cashUnlinked")}</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><Button type="button" variant="ghost" size="icon" title={t("moveUp")} aria-label={`${t("moveUp")} ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button><Button type="button" variant="ghost" size="icon" title={t("moveDown")} aria-label={`${t("moveDown")} ${i + 1}`} disabled={i === sources.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button><Button type="button" variant="ghost" size="icon" title={t("removeSource")} aria-label={`${t("removeSource")} ${i + 1}`} disabled={sources.length === 1} onClick={() => setSources(sources.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button></div>)}<Button type="button" variant="outline" size="sm" disabled={sources.length >= 20} onClick={() => setSources([...sources, { account_id: null, method: "cash" }])}><Plus className="size-4" />{t("addSource")}</Button></fieldset>
      <DialogFooter><Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>{t("cancel")}</Button><Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}