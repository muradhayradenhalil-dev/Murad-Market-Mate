import { explainError } from "@/lib/errors";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Minus, Plus, ReceiptText, ScanLine, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AccountPicker } from "@/components/shop/AccountPicker";
import { PageHeader } from "@/components/shop/AppShell";
import { ExpenseDialog } from "@/components/shop/ExpenseDialog";
import { MethodPicker } from "@/components/shop/MethodBadge";
import { Money } from "@/components/shop/Money";
import { ReceiptScanner } from "@/components/shop/ReceiptScanner";
import { ScanCamera } from "@/components/shop/ScanCamera";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { RECEIVE_METHODS, type ReceiveMethod } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { canOpen } from "@/lib/roles";
import { addScanned, parseScanSession, restockTotal, saleItems, saleTotal, setLine, validLines, type ScanLine as Line, type ScanMode, type ScanProduct, type ScanSession } from "@/lib/scan-session";
import { queueSale } from "@/lib/pending-sales";
import { isTransientSaleError } from "@/lib/sale-save-errors";
import { addStock, createSale, findBarcode, PRODUCT_UNITS, saveProduct, type ProductUnit } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/scan")({
  head: () => ({ meta: [
    { title: "Scan & quick entry — Murad Market Mate" },
    { name: "description", content: "Scan barcodes or receipts, or type items in, to record sales, restock and expenses in one place." },
    { property: "og:title", content: "Scan & quick entry — Murad Market Mate" },
    { property: "og:description", content: "Scan barcodes or receipts, or type items in, to record sales, restock and expenses in one place." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ScanPage,
});

const parent = getRouteApi("/_authenticated");
const STORE = "murad-scan-session-v1";
const MODES: { mode: ScanMode; key: DictKey; page: string }[] = [
  { mode: "sale", key: "modeQuickSale", page: "/sales" },
  { mode: "restock", key: "modeRestock", page: "/inventory" },
  { mode: "receipt", key: "modeReceipt", page: "/inventory" },
  { mode: "expense", key: "modeExpense", page: "/expenses" },
];
const toScan = (p: { id: string; name: string; unit: string; unit_price: number; unit_cost: number; stock: number }): ScanProduct => ({ id: p.id, name: p.name, unit: p.unit, unit_price: Number(p.unit_price), unit_cost: Number(p.unit_cost), stock: Number(p.stock) });
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

function ScanPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { role, user } = parent.useRouteContext();
  const modes = MODES.filter((m) => canOpen(role, m.page));
  const [session, setSession] = useState<ScanSession>(() => parseScanSession(window.sessionStorage.getItem(STORE)));
  const mode = modes.some((m) => m.mode === session.mode) ? session.mode : modes[0]?.mode ?? "sale";
  // Continuous scanning is the default: the camera starts reading as soon as the page opens.
  const [camera, setCamera] = useState<"off" | "one" | "many">("many");
  const [typed, setTyped] = useState("");
  const [matches, setMatches] = useState<ScanProduct[] | null>(null);
  const [draft, setDraft] = useState<{ barcode: string; name: string } | null>(null);
  const [method, setMethod] = useState<ReceiveMethod>("cash");
  const [accountId, setAccountId] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const [expense, setExpense] = useState(false);
  const cart = mode === "sale" || mode === "restock" ? mode : null;
  const lines = cart ? session[cart] : [];
  const cartRef = useRef(cart);
  cartRef.current = cart;

  useEffect(() => { window.sessionStorage.setItem(STORE, JSON.stringify({ ...session, mode })); }, [session, mode]);

  const add = useCallback((product: ScanProduct) => {
    const target = cartRef.current;
    if (!target) return;
    setSession((s) => ({ ...s, [target]: addScanned(s[target], product) }));
    toast.success(`${t("scanAdded")}: ${product.name}`);
  }, [t]);
  const change = (id: string, patch: Partial<Pick<Line, "qty" | "cost">>) => cart && setSession((s) => ({ ...s, [cart]: setLine(s[cart], id, patch) }));
  const remove = (id: string) => cart && setSession((s) => ({ ...s, [cart]: s[cart].filter((l) => l.product.id !== id) }));

  const onCode = useCallback(async (code: string) => {
    try {
      const hit = await findBarcode(code);
      if (hit) return add(toScan(hit));
      // An unknown code pauses the camera so the new product can be filled in.
      setCamera("off");
      setDraft({ barcode: code, name: "" });
    } catch (e) { toast.error(explainError(e, t)); }
  }, [add, t]);

  async function lookup(e: FormEvent) {
    e.preventDefault();
    const q = typed.trim();
    if (!q) return;
    try {
      const hit = await findBarcode(q);
      if (hit) { add(toScan(hit)); setTyped(""); setMatches(null); return; }
      const { data, error } = await supabase.from("products_read" as "products").select("id, name, unit, unit_price, unit_cost, stock").ilike("name", `%${q.replace(/[%_,()]/g, " ")}%`).order("name").limit(8);
      if (error) throw error;
      setMatches(data.map(toScan));
    } catch (e) { toast.error(explainError(e, t)); }
  }

  // One request id per list of items: retrying the same list after a dropped connection can never save it twice.
  const saleRequest = useRef({ key: "", id: "" });
  async function saveSale() {
    const items = saleItems(session.sale);
    if (!items.length || saving) return;
    const key = JSON.stringify([items, method]);
    if (saleRequest.current.key !== key) saleRequest.current = { key, id: crypto.randomUUID() };
    setSaving(true);
    const input = { sale_date: todayISO(), payment_method: method, customer_id: null, note: null, items, account_id: method === "cash" ? null : accountId || null, request_id: saleRequest.current.id };
    try {
      await createSale(input);
      saleRequest.current = { key: "", id: "" };
      setSession((s) => ({ ...s, sale: [] }));
      toast.success(t("saleSaved"));
      qc.invalidateQueries();
    } catch (e) {
      if (isTransientSaleError(e)) {
        // Kept on this phone under the same request id and retried automatically, like a sale typed in by hand.
        try {
          await queueSale({ id: input.request_id, userId: user.id, input, createdAt: new Date().toISOString() });
          saleRequest.current = { key: "", id: "" };
          setSession((s) => ({ ...s, sale: [] }));
          toast.error(t("saleConnectionProblem"));
        } catch { toast.error(explainError(e, t)); }
      } else toast.error(explainError(e, t));
    } finally { setSaving(false); }
  }

  async function saveRestock() {
    const ready = validLines(session.restock);
    if (!ready.length || saving) return;
    setSaving(true);
    const failed = new Set<string>();
    for (const l of ready) {
      try { await addStock(l.product.id, l.qty, l.cost > 0 ? l.cost : null, t("scanRestockNote")); } catch { failed.add(l.product.id); }
    }
    // Lines that saved leave the list so a retry cannot add them twice.
    setSession((s) => ({ ...s, restock: s.restock.filter((l) => failed.has(l.product.id)) }));
    setSaving(false);
    qc.invalidateQueries();
    if (failed.size) toast.error(t("scanRestockPartial")); else toast.success(t("stockAdded"));
  }

  return <div className="space-y-4 pb-36 md:pb-0">
    <PageHeader title={t("scanHub")} subtitle={t("scanHubSubtitle")} />
    <div role="tablist" aria-label={t("scanHub")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {modes.map((m) => {
        const count = m.mode === "sale" || m.mode === "restock" ? session[m.mode].length : 0;
        return <Button key={m.mode} role="tab" aria-selected={mode === m.mode} variant={mode === m.mode ? "default" : "outline"} className="h-12"
          onClick={() => { setSession((s) => ({ ...s, mode: m.mode })); setMatches(null); setDraft(null); if (m.mode !== "sale" && m.mode !== "restock") setCamera("off"); }}>
          {t(m.key)}{count > 0 ? ` (${count})` : ""}
        </Button>;
      })}
    </div>
    <p className="text-xs text-muted-foreground">{t("scanKept")}</p>

    {cart && <>
      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-soft" aria-label={t("scanBarcode")}>
        <div className="grid grid-cols-2 gap-2">
          {camera === "off" ? <>
            <Button variant="hero" className="h-auto min-h-12 whitespace-normal" onClick={() => { setDraft(null); setCamera("many"); }}><Camera />{t("scanContinuous")}</Button>
            <Button variant="secondary" className="h-auto min-h-12 whitespace-normal" onClick={() => { setDraft(null); setCamera("one"); }}><ScanLine />{t("scanOne")}</Button>
          </> : <Button variant="outline" className="col-span-2 h-12" onClick={() => setCamera("off")}>{t("scanStop")}</Button>}
        </div>
        {camera !== "off" && <ScanCamera continuous={camera === "many"} onCode={onCode} onDone={() => setCamera("off")} />}
        <form onSubmit={lookup} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input aria-label={t("scanTypeCode")} placeholder={t("scanTypeCode")} value={typed} onChange={(e) => { setTyped(e.target.value); setMatches(null); }} />
          <Button type="submit" disabled={!typed.trim()}>{t("scanAdd")}</Button>
        </form>
        {matches && (matches.length > 0 ? <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{t("scanPickMatch")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {matches.map((p) => <Button key={p.id} variant="outline" className="h-auto justify-between gap-2 whitespace-normal py-2 text-left" onClick={() => { add(p); setTyped(""); setMatches(null); }}>
              <span className="min-w-0 break-words">{p.name}</span><Money value={p.unit_price} className="shrink-0 text-sm text-muted-foreground" />
            </Button>)}
          </div>
        </div> : <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t("scanNoMatch")}</span>
          {canOpen(role, "/inventory") && <Button size="sm" onClick={() => { const q = typed.trim(); setDraft(/^\d{6,}$/.test(q) ? { barcode: q, name: "" } : { barcode: "", name: q }); setMatches(null); }}>{t("scanCreate")}</Button>}
        </div>)}
        {draft && (canOpen(role, "/inventory")
          ? <NewProductForm draft={draft} withStock={cart === "sale"} onCancel={() => setDraft(null)} onCreated={(p) => { add(p); setDraft(null); setTyped(""); qc.invalidateQueries({ queryKey: ["products"] }); }} />
          : <p role="alert" className="text-sm text-destructive">{t("scanUnknownCode")} — {draft.barcode}</p>)}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-soft" aria-label={t(cart === "sale" ? "modeQuickSale" : "modeRestock")}>
        {lines.length === 0 ? <p className="text-muted-foreground">{t("scanCartEmpty")}</p> : <ul className="divide-y">
          {lines.map((l) => <li key={l.product.id} className="space-y-2 py-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <div className="min-w-0">
                <p className="break-words font-semibold">{l.product.name}</p>
                <p className="text-xs text-muted-foreground">{t("inStock")}: {l.product.stock} {l.product.unit}{cart === "sale" && l.qty > l.product.stock ? <span className="ml-2 font-semibold text-destructive">{t("scanLowStockNote")}</span> : null}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label={`${t("delete")}: ${l.product.name}`} onClick={() => remove(l.product.id)}><Trash2 /></Button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" aria-label="−1" onClick={() => change(l.product.id, { qty: Math.max(0, Math.round((l.qty - 1) * 1000) / 1000) })}><Minus /></Button>
                <Input aria-label={`${t("quantity")}: ${l.product.name}`} type="number" inputMode="decimal" min="0" step="any" className="num w-20 text-center" value={Number.isFinite(l.qty) ? l.qty : ""} onChange={(e) => change(l.product.id, { qty: e.target.value === "" ? NaN : Number(e.target.value) })} />
                <Button variant="outline" size="icon" aria-label="+1" onClick={() => change(l.product.id, { qty: Math.round(((Number.isFinite(l.qty) ? l.qty : 0) + 1) * 1000) / 1000 })}><Plus /></Button>
              </div>
              {cart === "restock"
                ? <label className="text-xs text-muted-foreground">{t("unitCost")}<Input type="number" inputMode="decimal" min="0" step="any" className="num w-28" value={l.cost} onChange={(e) => change(l.product.id, { cost: Number(e.target.value) || 0 })} /></label>
                : <p className="ml-auto text-right text-sm"><Money value={l.product.unit_price} className="text-muted-foreground" /> × {Number.isFinite(l.qty) ? l.qty : 0} = <Money value={saleTotal([l])} className="font-bold" /></p>}
            </div>
          </li>)}
        </ul>}
        {lines.length > 0 && <>
          <p className="flex justify-between gap-3 border-t pt-3 text-lg font-bold"><span>{t("total")}</span><Money value={cart === "sale" ? saleTotal(lines) : restockTotal(lines)} /></p>
          {cart === "sale" && <div className="space-y-3">
            <div className="space-y-2"><Label>{t("paidWith")}</Label><MethodPicker value={method} onChange={(m) => { setMethod(m); setAccountId(""); }} options={RECEIVE_METHODS} /></div>
            {method !== "cash" && <AccountPicker id="scan-account" value={accountId} onChange={setAccountId} kind={method} />}
            <p className="text-xs text-muted-foreground">{t("scanCreditNote")}</p>
          </div>}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setSession((s) => ({ ...s, [cart]: [] }))}>{t("scanClear")}</Button>
            <Button variant="hero" className="h-12" disabled={saving || validLines(lines).length === 0} onClick={cart === "sale" ? saveSale : saveRestock}>{saving ? t("loading") : t(cart === "sale" ? "scanSaveSale" : "scanSaveRestock")}</Button>
          </div>
        </>}
      </section>
    </>}

    {mode === "receipt" && <section className="space-y-3 rounded-xl border bg-card p-4 shadow-soft">
      <p className="text-sm text-muted-foreground">{t("scanReceiptInfo")}</p>
      <Button variant="hero" className="h-12 w-full" onClick={() => setReceipt(true)}><Camera />{t("scanReceipt")}</Button>
    </section>}
    {mode === "expense" && <section className="space-y-3 rounded-xl border bg-card p-4 shadow-soft">
      <p className="text-sm text-muted-foreground">{t("scanExpenseInfo")}</p>
      <Button variant="hero" className="h-12 w-full" onClick={() => setExpense(true)}><ReceiptText />{t("addExpense")}</Button>
      <Button asChild variant="outline" className="w-full"><Link to="/expenses">{t("expenses")}</Link></Button>
    </section>}
    <p className="text-xs text-muted-foreground">{t("scanVoiceHint")}</p>
    {canOpen(role, "/inventory") && <ReceiptScanner open={receipt} onClose={() => setReceipt(false)} />}
    {canOpen(role, "/expenses") && <ExpenseDialog open={expense} onOpenChange={setExpense} />}
  </div>;
}

function NewProductForm({ draft, withStock, onCancel, onCreated }: { draft: { barcode: string; name: string }; withStock: boolean; onCancel: () => void; onCreated: (p: ScanProduct) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(draft.name);
  const [barcode, setBarcode] = useState(draft.barcode);
  const [unit, setUnit] = useState<ProductUnit>("piece");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [stock, setStock] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim() || !(Number(price) > 0)) return;
    setBusy(true);
    try {
      const starting = withStock ? Number(stock) || 0 : 0;
      const created = await saveProduct({ name: name.trim(), unit, unit_price: Number(price), unit_cost: Number(cost) || 0, low_stock_alert: 0, barcode: barcode.trim() || null, ...(starting > 0 ? { starting_stock: starting } : {}) });
      if (!created) throw new Error(t("somethingWrong"));
      toast.success(t("productSaved"));
      onCreated({ id: created.id, name: created.name, unit: created.unit, unit_price: Number(created.unit_price), unit_cost: Number(cost) || 0, stock: starting });
    } catch (err) { toast.error(message(err, t("somethingWrong"))); } finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-3 rounded-lg border border-primary/40 p-3">
    <p className="font-semibold">{draft.barcode ? t("scanUnknownCode") : t("newProduct")}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="np-name">{t("name")}</Label><Input id="np-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></div>
      <div className="space-y-1"><Label htmlFor="np-code">{t("barcode")}</Label><Input id="np-code" value={barcode} onChange={(e) => setBarcode(e.target.value)} /></div>
      <div className="space-y-1"><Label>{t("unit")}</Label>
        <Select value={unit} onValueChange={(v) => setUnit(v as ProductUnit)}><SelectTrigger aria-label={t("unit")}><SelectValue /></SelectTrigger>
          <SelectContent>{PRODUCT_UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><Label htmlFor="np-price">{t("unitPrice")}</Label><Input id="np-price" type="number" inputMode="decimal" min="0" step="any" className="num" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
      <div className="space-y-1"><Label htmlFor="np-cost">{t("unitCost")}</Label><Input id="np-cost" type="number" inputMode="decimal" min="0" step="any" className="num" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
      {withStock && <div className="space-y-1"><Label htmlFor="np-stock">{t("startingStock")}</Label><Input id="np-stock" type="number" inputMode="decimal" min="0" step="any" className="num" value={stock} onChange={(e) => setStock(e.target.value)} /></div>}
    </div>
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel}>{t("cancel")}</Button>
      <Button type="submit" variant="hero" disabled={busy}>{busy ? t("loading") : t("scanCreate")}</Button>
    </div>
  </form>;
}
