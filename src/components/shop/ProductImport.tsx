import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, ClipboardPaste, FileSpreadsheet, Loader2, ScanLine, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { explainError } from "@/lib/errors";
import { receiptBreakdown, roundTo } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { IMPORT_LIMIT, importProblem, importUnit, readProductFile, rowsFromCells, textCells, type ImportRow } from "@/lib/product-import";
import { scanReceipt } from "@/lib/receipt-scan.functions";
import { importProducts, PRODUCT_UNITS, type ProductUnit } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { BarcodeScanner } from "./BarcodeScanner";
import { shrink } from "./ReceiptScanner";

const source = "flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border bg-card p-3 text-center text-sm font-semibold shadow-soft active:bg-muted";

/** Adds many products at once from a pasted list, a file, a receipt photo or barcodes. Every row is checked by the owner before saving. */
export function ProductImport({ onPending }: { onPending?: (n: number) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const scan = useServerFn(scanReceipt);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [paste, setPaste] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [reading, setReading] = useState(false);
  const nextKey = useRef(1);
  useEffect(() => onPending?.(rows.length), [rows.length, onPending]);

  const add = useCallback((found: ImportRow[]) => {
    if (!found.length) { toast.error(t("importEmpty")); return; }
    const fresh = found.map((r) => ({ ...r, key: nextKey.current++ }));
    setRows((now) => {
      if (now.length + fresh.length > IMPORT_LIMIT) toast.error(t("importTooMany").replace("{n}", String(IMPORT_LIMIT)));
      return [...now, ...fresh].slice(0, IMPORT_LIMIT);
    });
  }, [t]);
  const edit = (key: number, patch: Partial<ImportRow>) => setRows((now) => now.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function fromFile(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try { add(await readProductFile(file)); } catch { toast.error(t("importFileUnreadable")); } finally { setReading(false); }
  }
  async function fromPhoto(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      const res = await scan({ data: { image: await shrink(file) } });
      if (res.error || !res.lines.length) { toast.error(t("receiptUnreadable")); return; }
      add(res.lines.map((l) => {
        const b = receiptBreakdown({ packs: l.packs, unitsPerPack: l.units_per_pack, quantity: l.quantity, lineTotal: l.line_total, unitCost: l.unit_cost });
        return { key: 0, name: l.name, unit: importUnit(l.unit), price: "", cost: b.unitCost == null ? "" : String(roundTo(b.unitCost, 2)), quantity: String(b.quantity), barcode: "" };
      }));
    } catch (e) { toast.error(explainError(e, t)); } finally { setReading(false); }
  }
  const onBarcode = useCallback((code: string) => {
    setCamera(false);
    add([{ key: 0, name: "", unit: "piece", price: "", cost: "", quantity: "", barcode: code }]);
  }, [add]);

  const ready = rows.filter((r) => !importProblem(r));
  const save = useMutation({
    mutationFn: () => importProducts(ready),
    onSuccess: ({ added, skipped }) => {
      const saved = new Set(ready.map((r) => r.key));
      setRows((now) => now.filter((r) => !saved.has(r.key)));
      if (added) toast.success(t("importAdded").replace("{n}", String(added)));
      if (skipped.length) toast.info(`${t("importSkipped")}: ${skipped.slice(0, 5).join(", ")}${skipped.length > 5 ? "…" : ""}`);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <div className="space-y-4">
      <fieldset disabled={reading || save.isPending} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button type="button" className={source} aria-expanded={paste !== null} onClick={() => setPaste((p) => (p === null ? "" : null))}>
          <ClipboardPaste className="size-6 text-primary" aria-hidden /> {t("importPaste")}
        </button>
        <label className={source}>
          <FileSpreadsheet className="size-6 text-primary" aria-hidden /> {t("importFile")}
          <input type="file" accept=".xlsx,.csv,.txt,text/csv,text/plain" className="sr-only" onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <label className={source}>
          {reading ? <Loader2 className="size-6 animate-spin text-primary" aria-hidden /> : <Camera className="size-6 text-primary" aria-hidden />} {reading ? t("loading") : t("importPhoto")}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <button type="button" className={source} onClick={() => setCamera(true)}>
          <ScanLine className="size-6 text-primary" aria-hidden /> {t("importBarcode")}
        </button>
      </fieldset>

      {paste !== null ? (
        <div className="space-y-2 rounded-2xl border bg-card p-4">
          <label htmlFor="import-paste" className="text-sm font-semibold">{t("importPasteLabel")}</label>
          <Textarea id="import-paste" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t("importPasteExample")} />
          <p className="text-sm text-muted-foreground">{t("importPasteHint")}</p>
          <Button disabled={!paste.trim()} onClick={() => { add(rowsFromCells(textCells(paste))); setPaste(null); }}>{t("importReview")}</Button>
        </div>
      ) : null}

      {rows.length ? (
        <section aria-label={t("importCheck")} className="space-y-3">
          <div>
            <h3 className="font-bold">{t("importCheck")} ({rows.length})</h3>
            <p className="text-sm text-muted-foreground">{t("importCheckHint")}</p>
          </div>
          <fieldset disabled={save.isPending}>
            <ul className="space-y-3">{rows.map((r) => <ReviewRow key={r.key} row={r} onEdit={(p) => edit(r.key, p)} onRemove={() => setRows((now) => now.filter((x) => x.key !== r.key))} />)}</ul>
          </fieldset>
          <Button className="w-full" size="lg" disabled={!ready.length || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? t("loading") : t("importSave").replace("{n}", String(ready.length))}
          </Button>
          {ready.length < rows.length ? <p className="text-center text-sm font-semibold text-loss">{t("importIncomplete").replace("{n}", String(rows.length - ready.length))}</p> : null}
        </section>
      ) : null}
      <BarcodeScanner open={camera} onClose={() => setCamera(false)} onResult={onBarcode} />
    </div>
  );
}

function ReviewRow({ row, onEdit, onRemove }: { row: ImportRow; onEdit: (p: Partial<ImportRow>) => void; onRemove: () => void }) {
  const { t } = useI18n();
  const problem = importProblem(row);
  const number = (field: "price" | "cost" | "quantity", label: DictKey) => (
    <label className="text-xs text-muted-foreground">
      {t(label)}
      <Input type="number" inputMode="decimal" min="0" step="any" value={row[field]} onChange={(e) => onEdit({ [field]: e.target.value })} className={cn("num text-foreground", field === "price" && problem === "price" && "border-loss")} />
    </label>
  );
  return (
    <li className="rounded-2xl border bg-card p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <label className="text-xs text-muted-foreground">
          {t("productName")}
          <Input value={row.name} onChange={(e) => onEdit({ name: e.target.value })} className={cn("text-foreground", problem === "name" && "border-loss")} />
        </label>
        <Button type="button" size="icon" variant="ghost" aria-label={`${t("remove")} ${row.name || row.barcode}`} onClick={onRemove}><X /></Button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {number("price", "importPrice")}
        {number("cost", "unitCost")}
        {number("quantity", "importQuantity")}
        <label className="text-xs text-muted-foreground">
          {t("unit")}
          <select value={row.unit} onChange={(e) => onEdit({ unit: e.target.value as ProductUnit })} className="flex h-9 w-full rounded-md border border-input bg-card px-2 text-base text-foreground md:text-sm">
            {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{t(`unit_${u}` as DictKey)}</option>)}
          </select>
        </label>
      </div>
      {row.barcode ? <p className="num mt-2 text-xs text-muted-foreground">{t("barcode")}: {row.barcode}</p> : null}
    </li>
  );
}
