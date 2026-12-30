import { explainError } from "@/lib/errors";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { AccountPicker } from "@/components/shop/AccountPicker";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { equbSummary } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { deleteRow, equbEntriesQuery, suppliersQuery, equbGroupsQuery, type EqubEntry, type EqubGroup } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/equb")({
  head: () => ({
    meta: [
      { title: "Equb — Murad Market Mate" },
      { name: "description", content: "Track Equb (ROSCA) contributions and payouts." },
      { property: "og:title", content: "Equb — Murad Market Mate" },
      { property: "og:description", content: "Track Equb (ROSCA) contributions and payouts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EqubPage,
});

const FREQS = ["daily", "weekly", "monthly"] as const;

function EqubPage() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [entry, setEntry] = useState<{ group: EqubGroup; kind: "contribution" | "payout" } | null>(null);
  const { data: groups = [], isLoading } = useQuery(equbGroupsQuery());
  const { data: entries = [] } = useQuery(equbEntriesQuery());

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("equb")}
        subtitle={t("equbSub")}
        action={
          <Button variant="hero" onClick={() => setOpen(true)}>
            <Plus /> {t("addEqub")}
          </Button>
        }
      />
      {groups.length === 0 ? (
        <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">{isLoading ? t("loading") : t("noEqub")}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <GroupCard key={g.id} g={g} entries={entries.filter((e) => e.group_id === g.id)} onRecord={(kind) => setEntry({ group: g, kind })} />
          ))}
        </div>
      )}
      <GroupDialog open={open} onOpenChange={setOpen} />
      <EntryDialog target={entry} onClose={() => setEntry(null)} />
    </div>
  );
}

function GroupCard({ g, entries, onRecord }: { g: EqubGroup; entries: EqubEntry[]; onRecord: (k: "contribution" | "payout") => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const s = equbSummary(g, entries);
  const del = useMutation({
    mutationFn: (v: { table: "equb_groups" | "equb_entries"; id: string }) => deleteRow(v.table, v.id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries({ queryKey: ["equb_groups"] });
      qc.invalidateQueries({ queryKey: ["equb_entries"] });
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <article className="rounded-2xl border bg-card p-4 shadow-soft">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold">{g.name}</h2>
          <p className="text-xs text-muted-foreground">
            <Money value={Number(g.contribution)} /> · {t(`freq_${g.frequency}` as DictKey)} · {g.members} {t("members")}
          </p>
        </div>
        <Button size="icon" variant="ghost" aria-label={t("delete")} onClick={() => window.confirm(t("confirmDelete")) && del.mutate({ table: "equb_groups", id: g.id })}>
          <Trash2 />
        </Button>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat label={t("equbPaid")} value={s.paid} />
        <Stat label={t("equbReceived")} value={s.received} />
        <Stat label={t("equbPot")} value={s.pot} />
        <Stat label={t("equbRemaining")} value={s.remainingToPay} />
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("equbRounds")}: <span className="num font-semibold">{s.rounds}</span> / {g.members}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => onRecord("contribution")}>
          <ArrowUpRight /> {t("recordContribution")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onRecord("payout")}>
          <ArrowDownLeft /> {t("recordPayout")}
        </Button>
      </div>
      {entries.length > 0 ? (
        <ul className="mt-3 divide-y border-t text-sm">
          {entries.slice(0, 8).map((e) => (
            <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-1.5">
              <span className="min-w-0 truncate">
                <span className={cn("font-semibold", e.kind === "payout" ? "text-profit" : "text-loss")}>{t(e.kind === "payout" ? "payout" : "contribution")}</span>{" "}
                <span className="text-xs text-muted-foreground">{e.entry_date}{e.note ? ` · ${e.note}` : ""}</span>
              </span>
              <Money value={Number(e.amount)} className="font-semibold" />
              <Button size="icon" variant="ghost" aria-label={t("delete")} onClick={() => window.confirm(t("confirmDelete")) && del.mutate({ table: "equb_entries", id: e.id })}>
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-muted/60 p-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd><Money value={value} className="font-bold" /></dd>
    </div>
  );
}

function GroupDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [members, setMembers] = useState("10");
  const [freq, setFreq] = useState<(typeof FREQS)[number]>("weekly");
  const [start, setStart] = useState(todayISO());
  useEffect(() => {
    if (open) { setName(""); setAmount(""); setMembers("10"); setFreq("weekly"); setStart(todayISO()); }
  }, [open]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("equb_groups").insert({
        name: name.trim(), contribution: Number(amount) || 0, members: Math.max(1, Math.floor(Number(members) || 1)), frequency: freq, start_date: start,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("equbSaved")); qc.invalidateQueries({ queryKey: ["equb_groups"] }); onOpenChange(false); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display text-xl">{t("addEqub")}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; if (!(Number(amount) > 0)) { toast.error(t("errInvalidAmount")); return; } save.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="eq-name">{t("equbName")}</Label>
            <Input id="eq-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="eq-amt">{t("contributionAmount")}</Label>
              <Input id="eq-amt" type="number" min="0.01" step="any" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eq-mem">{t("members")}</Label>
              <Input id="eq-mem" type="number" min="1" step="1" className="num" value={members} onChange={(e) => setMembers(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t("frequency")}</Label>
            <div className="grid grid-cols-3 gap-2">
              {FREQS.map((f) => (
                <button key={f} type="button" aria-pressed={freq === f} onClick={() => setFreq(f)}
                  className={cn("rounded-lg border px-2 py-2 text-sm font-semibold", freq === f ? "border-transparent bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
                  {t(`freq_${f}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eq-start">{t("startDate")}</Label>
            <Input id="eq-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EntryDialog({ target, onClose }: { target: { group: EqubGroup; kind: "contribution" | "payout" } | null; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const { data: suppliers = [] } = useQuery({ ...suppliersQuery(), enabled: target?.kind === "payout" });
  useEffect(() => {
    if (target) {
      setAccountId("");
      setSupplierId("");
      const g = target.group;
      setAmount(String(target.kind === "payout" ? Number(g.contribution) * g.members : Number(g.contribution)));
      setDate(todayISO());
      setNote("");
    }
  }, [target]);
  const save = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const { error } = await supabase.from("equb_entries").insert({
        group_id: target.group.id, kind: target.kind, amount: Number(amount) || 0, entry_date: date, note: note.trim() || null, account_id: accountId || null,
        supplier_id: target.kind === "payout" ? supplierId || null : null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("equbSaved")); qc.invalidateQueries(); onClose(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {target ? `${t(target.kind === "payout" ? "recordPayout" : "recordContribution")} · ${target.group.name}` : ""}
          </DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (Number(amount) > 0) save.mutate(); }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ee-amt">{t("amount")}</Label>
              <Input id="ee-amt" type="number" min="0" step="any" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ee-date">{t("date")}</Label>
              <Input id="ee-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ee-note">{t("note")}</Label>
            <Input id="ee-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <AccountPicker id="ee-account" value={accountId} onChange={setAccountId} />
          {target?.kind === "payout" && suppliers.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="ee-supplier">{t("paySupplier")}</Label>
              <select id="ee-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">{t("noSupplier")}</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          ) : null}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
