import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { unitPriceFromLineTotal } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { scanReceipt, type ScannedLine } from "@/lib/receipt-scan.functions";
import { addStock } from "@/lib/shop-data";
import { Money } from "./Money";

type Row = ScannedLine & { key: number; productId: string | null; search: string; qty: string; cost: string };

async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function ReceiptScanner({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const scan = useServerFn(scanReceipt);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [date, setDate] = useState({ value: "", uncertain: false, text: "" as string | null });
  const update = (key: number, patch: Partial<Row>) => setRows((r) => r?.map((x) => (x.key === key ? { ...x, ...patch } : x)) ?? null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const res = await scan({ data: { image: await shrink(file) } });
      if (res.error || res.lines.length === 0) { toast.error(t("receiptUnreadable")); return; }
      setDate({ value: res.date ?? "", uncertain: res.date_uncertain, text: res.date_text });
      setRows(res.lines.map((l, i) => {
        const cost = l.unit_cost ?? (l.line_total != null && l.quantity > 0 ? unitPriceFromLineTotal(l.line_total, l.quantity) : null);
        return { ...l, key: i, productId: null, search: l.name, qty: String(l.quantity), cost: cost == null ? "" : String(cost) };
      }));
    } catch { toast.error(t("receiptUnreadable")); } finally { setBusy(false); }
  }

  async function save() {
    const ready = (rows ?? []).filter((r) => r.productId && Number(r.qty) > 0);
    if (!ready.length) { toast.error(t("receiptPickProducts")); return; }
    setSaving(true);
    let ok = 0;
    for (const r of ready) {
      try {
        await addStock(r.productId as string, Number(r.qty), r.cost ? Number(r.cost) : null, t("receiptScanNote"), { moved_on: date.value || null, ...(r.packs ? { bulk_qty: r.packs } : {}) });
        ok++;
      } catch { /* reported below */ }
    }
    setSaving(false);
    qc.invalidateQueries();
    if (ok === ready.length) { toast.success(`${t("receiptAdded")}: ${ok}`); close(); }
    else toast.error(`${t("receiptPartial")} ${ok}/${ready.length}`);
  }
  function close() { setRows(null); onClose(); }

  return <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{t("scanReceipt")}</DialogTitle></DialogHeader>
      {!rows ? <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("scanReceiptHelp")}</p>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center font-semibold">
          {busy ? <Loader2 className="size-8 animate-spin" /> : <Camera className="size-8" />}
          {busy ? t("readingReceipt") : t("takeReceiptPhoto")}
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </div> : <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("receiptReview")}</p>
        <label className={`block rounded-lg border p-3 text-sm ${date.uncertain ? "border-amber-500 bg-amber-50 dark:bg-amber-950/30" : ""}`}>
          <span className="font-semibold">{t("receiptDate")}</span>
          {date.text ? <span className="ms-2 text-muted-foreground">({t("receiptDateWritten")}: {date.text})</span> : null}
          <Input type="date" className="mt-1" value={date.value} onChange={(e) => setDate((d) => ({ ...d, value: e.target.value, uncertain: false }))} />
          {date.uncertain ? <span className="mt-1 block text-xs text-amber-700 dark:text-amber-400">{t("receiptDateCheck")}</span> : null}
        </label>
        {rows.map((r) => <ReceiptRow key={r.key} row={r} onChange={(p) => update(r.key, p)} />)}
      </div>}
      {rows ? <DialogFooter className="gap-2">
        <Button variant="ghost" onClick={() => setRows(null)}>{t("scanAgain")}</Button>
        <Button variant="hero" disabled={saving} onClick={save}>{t("addToStock")}</Button>
      </DialogFooter> : null}
    </DialogContent>
  </Dialog>;
}

function ReceiptRow({ row, onChange }: { row: Row; onChange: (p: Partial<Row>) => void }) {
  const { t } = useI18n();
  const term = row.search.trim();
  const { data: matches = [] } = useQuery({
    queryKey: ["receipt-match", term],
    enabled: term.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id, name, unit").ilike("name", `%${term.replace(/[%_,()]/g, " ")}%`).order("name").limit(8);
      if (error) throw error;
      return data;
    },
  });
  return <div className="space-y-2 rounded-lg border p-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
      <span className="font-semibold">{row.name}</span>
      <span className="text-muted-foreground">{row.packs && row.units_per_pack ? `${row.packs} × ${row.units_per_pack} ` : ""}{row.line_total != null ? <Money value={row.line_total} /> : null}</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Input aria-label={t("searchProducts")} value={row.search} onChange={(e) => onChange({ search: e.target.value, productId: null })} />
      <Select value={row.productId ?? "skip"} onValueChange={(v) => onChange({ productId: v === "skip" ? null : v })}>
        <SelectTrigger aria-label={t("receiptMatch")}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="skip">{t("receiptSkip")}</SelectItem>
          {matches.map((m) => <SelectItem key={m.id} value={m.id}>{m.name} ({m.unit})</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <label className="text-xs text-muted-foreground">{t("quantity")}<Input type="number" inputMode="decimal" min="0" step="any" value={row.qty} onChange={(e) => onChange({ qty: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">{t("unitCost")}<Input type="number" inputMode="decimal" min="0" step="any" value={row.cost} onChange={(e) => onChange({ cost: e.target.value })} /></label>
    </div>
  </div>;
}
