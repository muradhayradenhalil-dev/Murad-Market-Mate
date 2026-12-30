import { explainError } from "@/lib/errors";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { profitBoxSummary } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { deleteRow, profitBoxQuery, venturesQuery, type Venture } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/ventures")({
  head: () => ({ meta: [
    { title: "Profit box & ventures — Murad Market Mate" },
    { name: "description", content: "Set profit aside and track side ventures like coffee trading separately from the shop." },
    { property: "og:title", content: "Profit box & ventures — Murad Market Mate" },
    { property: "og:description", content: "Set profit aside and track side ventures like coffee trading separately from the shop." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loader: async ({ context }) => { await Promise.all([context.queryClient.ensureQueryData(venturesQuery()), context.queryClient.ensureQueryData(profitBoxQuery())]); },
  component: VenturesPage,
});

type Kind = "set_aside" | "withdraw" | "invest" | "venture_income" | "venture_expense" | "return";
const VENTURE_KINDS: Kind[] = ["invest", "venture_income", "venture_expense", "return"];

function VenturesPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: ventures } = useSuspenseQuery(venturesQuery());
  const { data: entries } = useSuspenseQuery(profitBoxQuery());
  const sum = profitBoxSummary(entries);
  const [entry, setEntry] = useState<{ venture: Venture | null; kind: Kind } | null>(null);
  const [newVenture, setNewVenture] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ventures"] }); qc.invalidateQueries({ queryKey: ["profit_box_entries"] }); };
  const del = useMutation({ mutationFn: (id: string) => deleteRow("profit_box_entries", id), onSuccess: () => { refresh(); toast.success(t("deleted")); }, onError: (e) => toast.error(explainError(e, t)) });
  const name = (id: string | null) => ventures.find((v) => v.id === id)?.name ?? t("profitBox");
  return <div className="space-y-6">
    <PageHeader title={t("ventures")} subtitle={t("venturesSubtitle")} action={<Button variant="hero" onClick={() => setNewVenture(true)}><Plus />{t("addVenture")}</Button>} />
    <section className="rounded-xl border bg-card p-5 shadow-soft">
      <p className="text-sm text-muted-foreground">{t("profitBoxBalance")}</p>
      <Money value={sum.box} className="mt-1 block font-display text-3xl font-bold" />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => setEntry({ venture: null, kind: "set_aside" })}><Plus />{t("kind_set_aside")}</Button>
        <Button variant="outline" onClick={() => setEntry({ venture: null, kind: "withdraw" })}>{t("kind_withdraw")}</Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t("profitBoxNote")}</p>
    </section>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {ventures.map((v) => { const s = sum.ventures[v.id]; return <article key={v.id} className="rounded-xl border bg-card p-4 shadow-soft">
        <h2 className="break-words text-lg font-bold">{v.name}</h2>{v.note ? <p className="text-sm text-muted-foreground">{v.note}</p> : null}
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {([["invested", s?.invested ?? 0], ["ventureIncome", s?.income ?? 0], ["ventureExpense", s?.expense ?? 0], ["returnedToBox", s?.returned ?? 0], ["ventureProfit", s?.profit ?? 0], ["ventureCapital", s?.capital ?? 0]] as const).map(([k, val]) => <div key={k}><dt className="text-xs text-muted-foreground">{t(k)}</dt><dd className="font-bold"><Money value={val} signed={k === "ventureProfit"} /></dd></div>)}
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">{VENTURE_KINDS.map((k) => <Button key={k} size="sm" variant="outline" onClick={() => setEntry({ venture: v, kind: k })}>{t(`kind_${k}`)}</Button>)}</div>
      </article>; })}
    </div>
    {ventures.length === 0 ? <p className="text-center text-muted-foreground">{t("noVentures")}</p> : null}
    <section><h2 className="mb-2 text-lg font-bold">{t("history")}</h2>
      {entries.length === 0 ? <p className="text-muted-foreground">{t("noBoxEntries")}</p> : <ul className="divide-y rounded-xl border bg-card">{entries.map((e) => <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 p-3">
        <div className="min-w-0"><p className="truncate font-semibold">{t(`kind_${e.kind as Kind}`)} · {name(e.venture_id)}</p><p className="truncate text-xs text-muted-foreground">{e.entry_date}{e.note ? ` · ${e.note}` : ""}</p></div>
        <Money value={Number(e.amount)} className="font-semibold" />
        <Button size="icon" variant="ghost" aria-label={t("delete")} disabled={del.isPending} onClick={() => window.confirm(t("confirmDelete")) && del.mutate(e.id)}><Trash2 /></Button>
      </li>)}</ul>}
    </section>
    {entry ? <EntryDialog {...entry} max={entry.kind === "withdraw" || entry.kind === "invest" ? sum.box : entry.kind === "return" && entry.venture ? (sum.ventures[entry.venture.id]?.capital ?? 0) : null} onClose={() => setEntry(null)} onSaved={refresh} /> : null}
    {newVenture ? <VentureDialog onClose={() => setNewVenture(false)} onSaved={refresh} /> : null}
  </div>;
}

function EntryDialog({ venture, kind: initial, max, onClose, onSaved }: { venture: Venture | null; kind: Kind; max: number | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<Kind>(initial);
  const [amount, setAmount] = useState(""); const [date, setDate] = useState(todayISO()); const [note, setNote] = useState("");
  const save = useMutation({ mutationFn: async () => {
    const { error } = await supabase.from("profit_box_entries").insert({ venture_id: venture?.id ?? null, kind, amount: Number(amount), entry_date: date, note: note.trim() || null });
    if (error) throw error;
  }, onSuccess: () => { onSaved(); onClose(); toast.success(t("saved")); }, onError: (e) => toast.error(explainError(e, t)) });
  const kinds: Kind[] = venture ? VENTURE_KINDS : ["set_aside", "withdraw"];
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>{venture?.name ?? t("profitBox")}</DialogTitle></DialogHeader>
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const a = Number(amount); if (!(a > 0)) return; if (max != null && initial === kind && a > max) { toast.error(t("notEnoughInBox")); return; } save.mutate(); }}>
      <div className="space-y-1.5"><Label>{t("type")}</Label><Select value={kind} onValueChange={(v) => setKind(v as Kind)}><SelectTrigger aria-label={t("type")}><SelectValue /></SelectTrigger><SelectContent>{kinds.map((k) => <SelectItem key={k} value={k}>{t(`kind_${k}` as DictKey)}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1.5"><Label htmlFor="box-amount">{t("amount")}</Label><Input id="box-amount" type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="box-date">{t("date")}</Label><Input id="box-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="box-note">{t("note")}</Label><Input id="box-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button><Button type="submit" variant="hero" disabled={save.isPending}>{t("save")}</Button></DialogFooter>
    </form></DialogContent></Dialog>;
}

function VentureDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(""); const [note, setNote] = useState("");
  const save = useMutation({ mutationFn: async () => { const { error } = await supabase.from("ventures").insert({ name: name.trim(), note: note.trim() || null }); if (error) throw error; }, onSuccess: () => { onSaved(); onClose(); toast.success(t("saved")); }, onError: (e) => toast.error(explainError(e, t)) });
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>{t("addVenture")}</DialogTitle></DialogHeader>
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
      <div className="space-y-1.5"><Label htmlFor="v-name">{t("name")}</Label><Input id="v-name" required placeholder={t("ventureExample")} value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="v-note">{t("note")}</Label><Input id="v-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button><Button type="submit" variant="hero" disabled={save.isPending}>{t("save")}</Button></DialogFooter>
    </form></DialogContent></Dialog>;
}
