import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { stockStatus } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { addStock, fetchAll } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/reorder")({
  head: () => ({ meta: [
    { title: "Restock list — Murad Market Mate" },
    { name: "description", content: "Products that are running low or finished, plus other items to buy." },
    { property: "og:title", content: "Restock list — Murad Market Mate" },
    { property: "og:description", content: "Products that are running low or finished, plus other items to buy." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ReorderPage,
});

type LowProduct = { id: string; name: string; unit: string; stock: number; low_stock_alert: number };
type Note = { id: string; name: string; created_at: string };

/** One restock list: products at or under their alert level (from stock) and free-text items to buy. */
function ReorderPage() {
  const { t } = useI18n();
  const { permissions } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const low = useQuery({
    queryKey: ["products", "low-list"],
    queryFn: () => fetchAll<LowProduct>((a, b) => supabase.from("low_stock_products" as "products").select("id,name,unit,stock,low_stock_alert").order("stock").order("id").range(a, b)),
  });
  const notes = useQuery({
    queryKey: ["reorder_items"],
    queryFn: () => fetchAll<Note>((a, b) => supabase.from("reorder_items").select("id,name,created_at").order("created_at", { ascending: false }).order("id").range(a, b)),
  });
  const restock = useMutation({
    mutationFn: async (p: LowProduct) => {
      const n = Number(qty[p.id]);
      if (!(n > 0)) throw new Error(t("quantityAboveZero"));
      await addStock(p.id, n, null, null);
      return p.id;
    },
    onSuccess: (id) => { setQty((q) => ({ ...q, [id]: "" })); toast.success(t("stockAdded")); qc.invalidateQueries({ queryKey: ["products"] }); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const add = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      const { error } = await supabase.from("reorder_items").insert({ name: name.trim() });
      if (error) throw error;
    },
    onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["reorder_items"] }); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("reorder_items").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success(t("deleted")); qc.invalidateQueries({ queryKey: ["reorder_items"] }); },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return <div className="space-y-6">
    <PageHeader title={t("reorderList")} />
    <section className="space-y-2" aria-labelledby="low-title">
      <h2 id="low-title" className="text-lg font-bold">{t("restockLowTitle")}{low.data ? ` (${low.data.length})` : ""}</h2>
      {low.isError ? <p role="alert" className="text-sm text-destructive">{explainError(low.error, t)}</p>
        : !low.data ? <p className="text-sm text-muted-foreground">{t("loading")}</p>
        : low.data.length === 0 ? <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{t("restockNothingLow")}</p>
        : <ul className="divide-y rounded-xl border bg-card" data-testid="low-list">
          {low.data.map((p) => {
            const st = stockStatus(p.stock, p.low_stock_alert);
            return <li key={p.id} className="space-y-2 p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <p className="min-w-0 break-words font-semibold">{p.name}</p>
                <span className="shrink-0 rounded-full bg-loss/10 px-2 py-0.5 text-[11px] font-semibold text-loss">{t(st === "out" ? "outOfStock" : "lowStock")}</span>
              </div>
              <p className="text-xs text-muted-foreground">{t("inStock")}: <span className="num font-semibold">{Number(p.stock)}</span> {t(`unit_${p.unit}` as DictKey)} · {t("alertAt")} {Number(p.low_stock_alert)}</p>
              {permissions.edit_stock && <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); restock.mutate(p); }}>
                <Input type="number" inputMode="decimal" min="0.001" step="any" className="num" aria-label={`${t("qtyToAdd")}: ${p.name}`} placeholder={t("qtyToAdd")} value={qty[p.id] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [p.id]: e.target.value }))} required />
                <Button type="submit" variant="outline" disabled={restock.isPending}><PackagePlus />{t("restock")}</Button>
              </form>}
            </li>;
          })}
        </ul>}
    </section>
    <section className="space-y-2" aria-labelledby="notes-title">
      <h2 id="notes-title" className="text-lg font-bold">{t("restockOtherTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("reorderHint")}</p>
      {permissions.edit_stock && <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Input aria-label={t("itemName")} placeholder={t("itemName")} value={name} onChange={(e) => setName(e.target.value)} required />
        <Button disabled={add.isPending}>{t("addItem")}</Button>
      </form>}
      {notes.isError ? <p role="alert" className="text-sm text-destructive">{explainError(notes.error, t)}</p> : notes.data?.length ? <ul className="divide-y rounded-xl border bg-card">
        {notes.data.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3">
          <span className="min-w-0 break-words font-semibold">{r.name}</span>
          {permissions.edit_stock && permissions.delete_records && <Button variant="ghost" size="icon" aria-label={`${t("delete")}: ${r.name}`} disabled={remove.isPending} onClick={() => window.confirm(t("confirmDelete")) && remove.mutate(r.id)}><Trash2 /></Button>}
        </li>)}
      </ul> : null}
    </section>
  </div>;
}
