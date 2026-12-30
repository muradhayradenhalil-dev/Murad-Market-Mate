import { useModules } from "@/hooks/use-modules";
import { stockBarPct } from "@/lib/finance";
import { explainError } from "@/lib/errors";
import { categoryLabel, categorySuggestions, categoryValue } from "@/lib/business-presets";
import { StockAdjustment, StockAudit } from "@/components/shop/StockIntegrity";
import { Link, createFileRoute, getRouteApi } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, BarChart3, Camera, ListOrdered, Package, PackagePlus, Pencil, Plus, Printer, ScanLine, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ProductFilters } from "@/components/shop/ProductCatalog";
import { BarcodeScanner } from "@/components/shop/BarcodeScanner";
import { ReceiptScanner } from "@/components/shop/ReceiptScanner";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { printBrowserReceipt } from "@/lib/print-receipt";
import { categoryReport, PAYMENT_METHODS, batchProfits, bulkToRetail, expiryStatus, stockStatus } from "@/lib/finance";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import {
  addStock,
  deleteRow,
  PRODUCT_UNITS,
  productBatchesQuery,
  stockPageQuery, stockOverviewQuery, stockForPrint, findBarcode, STOCK_PAGE_SIZE,
  productSalesQuery,
  saveProduct,
  type Product,
  type ProductUnit,
  shopProfileQuery,
} from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => ({
    meta: [
      { title: "Stock — Murad Market Mate" },
      { name: "description", content: "Products, stock levels, incoming goods and low-stock alerts." },
      { property: "og:title", content: "Stock — Murad Market Mate" },
      { property: "og:description", content: "Products, stock levels, incoming goods and low-stock alerts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InventoryPage,
});

const unitKey = (u: string) => `unit_${u}` as DictKey;

function InventoryPage() {
  const { t, lang } = useI18n();
  const { permissions } = getRouteApi("/_authenticated").useRouteContext();
  const modules = useModules();
  const lowOnly = false;
  const [audit, setAudit] = useState(false);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const today = todayISO();
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [showReport, setShowReport] = useState(false);
  const { data: overview = [] } = useQuery(stockOverviewQuery());
  const [editing, setEditing] = useState<Product | null | "new">(null);
  const [restocking, setRestocking] = useState<Product | null>(null);
  const [batchesOf, setBatchesOf] = useState<Product | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const [newCode, setNewCode] = useState("");
  const onScan = useCallback(
    async (code: string) => {
      setScanning(false);
      try {
      const hit = await findBarcode(code);
      if (hit) {
        setSearch(code); setPage(0);
        setRestocking(hit);
      } else {
        toast(t("scanNewProduct"));
        setNewCode(code);
        setEditing("new");
      }
      } catch (e) { toast.error(explainError(e, t)); }
    },
    [t],
  );
  const { data: stockPage, isFetching: isLoading, isError, refetch } = useQuery({ ...stockPageQuery(page, search, cat, lowOnly), placeholderData: keepPreviousData });
  const data = stockPage?.rows ?? [];
  const categories = [...new Set(overview.map((p) => p.category?.trim() || ""))].sort();
  const onSearch = useCallback((v: string) => { setSearch(v); setPage(0); }, []);
  const { data: soldItems = [] } = useQuery({ ...productSalesQuery(), enabled: showReport });
  const report = categoryReport(
    overview,
    soldItems.map((i) => ({ ...i, payment_method: i.sales?.payment_method ?? "" })),
  );
  const catName = (c: string) => categoryLabel(c, lang) || t("uncategorized");

  const storeName = useQuery(shopProfileQuery()).data?.profile?.store_name;
  const list = data;
  const value = overview.reduce((sum, p) => sum + Math.max(Number(p.stock), 0) * Number(p.unit_cost), 0);
  const lowCount = overview.filter((p) => stockStatus(p.stock, p.low_stock_alert) !== "ok").length;
  const printing = useMutation({ mutationFn: async (w: Window) => ({ products: await stockForPrint(search, cat, lowOnly), w }), onSuccess: ({ products, w }) => {
    const printed = printBrowserReceipt({ title: t("inventory"), lang, storeName: storeName || t("myShop"), contact: [], lines: [today], rows: products.map((p) => ({ label: `${p.name} · ${p.stock} ${t(unitKey(p.unit))}`, value: formatMoney(Number(p.unit_price), lang) })), footer: "" }, w);
    if (!printed) toast.error(t("printBlocked"));
  }, onError: (e) => toast.error(explainError(e, t)) });

  const del = useMutation({
    mutationFn: (id: string) => deleteRow("products", id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <div>
      <PageHeader
        title={t("inventory")}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            {permissions.export_data ? <Button variant="outline" disabled={printing.isPending} onClick={() => { const w = window.open("", "_blank", "width=420,height=680"); if (!w) { toast.error(t("printBlocked")); return; } printing.mutate(w); }}>
              <Printer /> {t("printStock")}
            </Button> : null}
            {modules.scan ? <Button variant="outline" onClick={() => setScanning(true)}>
              <ScanLine /> {t("scanBarcode")}
            </Button> : null}
            {modules.scan ? <Button variant="outline" onClick={() => setReceipt(true)}>
              <Camera /> {t("scanReceipt")}
            </Button> : null}
            <Button disabled={!permissions.edit_stock} variant="hero" onClick={() => { setNewCode(""); setEditing("new"); }}>
              <Plus /> {t("newProduct")}
            </Button>
          </div>
        }
      />

      {lowCount > 0 ? (
        <div role="status" data-testid="low-stock-banner" className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-loss/40 bg-loss/10 p-3 print:hidden">
          <p className="min-w-0 text-sm font-semibold">{lowCount} {t(lowCount === 1 ? "lowBannerOne" : "lowBanner")}</p>
          {modules.reorder ? <Button asChild size="sm" variant="hero"><Link to="/reorder">{t("restockAll")}</Link></Button> : null}
        </div>
      ) : null}
      <section className="grid grid-cols-2 gap-3">
        <div className="min-w-0 rounded-2xl surface-hero p-4">
          <p className="text-xs font-semibold opacity-80">{t("stockValue")}</p>
          <Money value={value} className="mt-1 block whitespace-normal font-display text-[clamp(1.05rem,5.4vw,1.5rem)] font-bold leading-tight [overflow-wrap:anywhere]" />
        </div>
        <Link to="/reorder" disabled={!modules.reorder} aria-label={modules.reorder ? t("reorderList") : undefined} className="min-w-0 rounded-2xl border bg-card p-4 text-left shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">{t("lowStock")}</p>
          <p className={`num mt-1 font-display text-2xl font-bold ${lowCount ? "text-loss" : ""}`}>{lowCount}</p>
          {modules.reorder ? <p className="text-[11px] text-muted-foreground">{t("reorderList")}</p> : null}
        </Link>
      </section>

      <div className="sticky top-0 z-10 mt-4 space-y-3 bg-background py-3 print:hidden">
        <ProductFilters search={search} onSearch={onSearch} category={cat} onCategory={(v) => { setCat(v); setPage(0); }} categories={categories} />
        <Button variant="outline" onClick={() => setAudit(true)}>{t("stockAudit")}</Button>
        <Button disabled={!permissions.see_profit} variant="outline" onClick={() => setShowReport((v) => !v)} aria-pressed={showReport}><BarChart3 />{t("categoryReport")}</Button>
        {permissions.see_profit ? <Button asChild variant="outline" className="ml-2"><Link to="/products"><ListOrdered />{t("productRanking")}</Link></Button> : null}
      </div>
      {showReport && report.length > 0 ? (
        <section className="mt-4 print:hidden">
          <h2 className="mb-2 font-display text-lg font-bold">{t("categoryReport")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {report.map((r) => (
              <button
                type="button"
                key={r.category}
                onClick={() => { setCat(cat === r.category ? null : r.category); setPage(0); }}
                className={`rounded-xl border bg-card p-4 text-left shadow-soft ${cat === r.category ? "ring-2 ring-primary" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate font-semibold">{catName(r.category)}</p>
                  <span className="shrink-0 text-xs text-muted-foreground">{r.productCount} {t("products")}</span>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted-foreground">{t("sales")}</dt><dd><Money value={r.revenue} className="font-bold" /></dd></div>
                  <div><dt className="text-muted-foreground">{t("stockValue")}</dt><dd><Money value={r.stockValue} className="font-bold" /></dd></div>
                  <div><dt className="text-muted-foreground">{t("profitLoss")}</dt><dd><Money value={r.profit} signed className={`font-bold ${r.profit < 0 ? "text-loss" : ""}`} /></dd></div>
                </dl>
                <p className="mt-2 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                  {PAYMENT_METHODS.map((m) => (
                    <span key={m}>{t(m === "credit" ? "creditMethod" : m)}: <Money value={r.byMethod[m]} /></span>
                  ))}
                </p>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-4" aria-busy={isLoading}>
        {isError && <Button variant="outline" onClick={() => refetch()}>{t("somethingWrong")}</Button>}
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{isLoading ? t("loading") : search || cat !== null ? t("noMatchingProducts") : t("noProducts")}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {list.map((p) => {
              const st = stockStatus(p.stock, p.low_stock_alert);
              return (
                <li key={p.id} className="flex min-w-0 flex-col rounded-lg border bg-card p-3 shadow-soft">
                  <Button asChild={permissions.see_profit} variant="ghost" disabled={isLoading && !stockPage} className="h-auto min-h-20 min-w-0 items-start justify-start gap-2 whitespace-normal p-0 text-left" {...(permissions.see_profit ? {} : { onClick: () => permissions.edit_stock && setEditing(p), "aria-label": `${t("editProduct")}: ${p.name}` })}>
                    {permissions.see_profit ? (
                      <Link to="/products/$productId" params={{ productId: p.id }} aria-label={`${t("productProfit")}: ${p.name}`}><ProductSummary p={p} category={catName(p.category || "")} /></Link>
                    ) : <ProductSummary p={p} category={catName(p.category || "")} />}
                  </Button>
                  <div className="mt-2 flex-1 border-t pt-2">
                    <p className={`num font-display font-bold ${st !== "ok" ? "text-loss" : ""}`}>
                      {Number(p.stock)} {t(unitKey(p.unit))}
                    </p>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden data-testid="stock-bar">
                      <span className={`block h-full rounded-full ${st !== "ok" ? "bg-loss" : "bg-primary"}`} style={{ width: `${stockBarPct(p.stock, p.low_stock_alert)}%` }} />
                    </span>
                    {st !== "ok" ? (
                      <p className="text-[11px] font-semibold text-loss">{t(st === "out" ? "outOfStock" : "lowStock")}</p>
                    ) : null}
                    {(() => {
                      const ex = Number(p.stock) > 0 ? expiryStatus(p.expiry_date, today) : "none";
                      if (ex === "none") return null;
                      return (
                        <p className={`text-[11px] ${ex === "ok" ? "text-muted-foreground" : "font-semibold text-loss"}`}>
                          {ex === "expired" ? t("expired") : ex === "soon" ? t("expiresSoon") : t("expiryDate")} ·{" "}
                          {formatDate(p.expiry_date as string, lang, { weekday: undefined })}
                        </p>
                      );
                    })()}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between border-t pt-2 print:hidden">
                  <Button variant="ghost" size="icon" disabled={!permissions.see_profit} aria-label={t("batchProfit")} title={t("batchProfit")} onClick={() => setBatchesOf(p)}>
                    <BarChart3 />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("restock")} title={t("restock")} disabled={!permissions.edit_stock} onClick={() => setRestocking(p)}>
                    <PackagePlus />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("edit")} disabled={!permissions.edit_stock} onClick={() => setEditing(p)}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("delete")}
                    disabled={!permissions.delete_records}
                    onClick={() => window.confirm(t("confirmDelete")) && del.mutate(p.id)}
                  >
                    <Trash2 />
                  </Button>
                  <Button size="sm" variant="outline" disabled={!permissions.edit_stock} onClick={() => setAdjusting(p)}>{t("adjustStock")}</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between print:hidden"><span className="text-sm text-muted-foreground">{t("page")} {page + 1} / {Math.max(1, Math.ceil((stockPage?.total ?? 0) / STOCK_PAGE_SIZE))} · {stockPage?.total ?? 0} {t("products")}</span><div className="flex gap-1"><Button size="icon" variant="outline" aria-label={t("previousPage")} title={t("previousPage")} disabled={page === 0 || isLoading} onClick={() => setPage((p) => p - 1)}><ChevronLeft /></Button><Button size="icon" variant="outline" aria-label={t("nextPage")} title={t("nextPage")} disabled={(page + 1) * STOCK_PAGE_SIZE >= (stockPage?.total ?? 0) || isLoading} onClick={() => setPage((p) => p + 1)}><ChevronRight /></Button></div></div>
      <StockAdjustment product={adjusting} onClose={() => setAdjusting(null)} />
      <StockAudit open={audit} onClose={() => setAudit(false)} />
      <ProductDialog product={editing} initialBarcode={newCode} onClose={() => setEditing(null)} />
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onResult={onScan} />
      <ReceiptScanner open={receipt} onClose={() => setReceipt(false)} />
      <RestockDialog product={restocking} onClose={() => setRestocking(null)} />
      <BatchDialog product={batchesOf} onClose={() => setBatchesOf(null)} />
    </div>
  );
}

function ProductSummary({ p, category }: { p: Product; category: string }) {
  const { t } = useI18n();
  return (
    <>
      <Package className="mt-1 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words font-semibold">{p.name}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{category}</span>
        <span className="block text-xs text-muted-foreground"><Money value={Number(p.unit_price)} /> / {t(unitKey(p.unit))}</span>
      </span>
    </>
  );
}

function ProductDialog({ product, initialBarcode, onClose }: { product: Product | null | "new"; initialBarcode: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const open = product !== null;
  const existing = product && product !== "new" ? product : null;
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<ProductUnit>("piece");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [alertAt, setAlertAt] = useState("");
  const [start, setStart] = useState("");
  const [bulkName, setBulkName] = useState("");
  const [perBulk, setPerBulk] = useState("");
  const [category, setCategory] = useState("");
  const [barcode, setBarcode] = useState("");
  const [aliases, setAliases] = useState("");
  const [scan, setScan] = useState(false);
  const onCode = useCallback((c: string) => { setBarcode(c); setScan(false); }, []);
  const { data: allProducts = [] } = useQuery(stockOverviewQuery());
  const { data: shopInfo } = useQuery(shopProfileQuery());
  const knownCats = categorySuggestions(shopInfo?.profile?.business_type, [...new Set(allProducts.map((p) => p.category?.trim()).filter(Boolean))] as string[]);

  useEffect(() => {
    if (!open) return;
    setName(existing?.name ?? "");
    setUnit((existing?.unit as ProductUnit) ?? "piece");
    setPrice(existing ? String(existing.unit_price) : "");
    setCost(existing ? String(existing.unit_cost) : "");
    setAlertAt(existing ? String(existing.low_stock_alert) : "");
    setStart("");
    setCategory(categoryLabel(existing?.category ?? "", lang));
    setBarcode(existing?.barcode ?? initialBarcode);
    setAliases((existing?.aliases ?? []).join(", "));
    setBulkName(existing?.bulk_unit_name ?? "");
    setPerBulk(existing?.units_per_bulk ? String(existing.units_per_bulk) : "");
  }, [open, existing, initialBarcode, lang]);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      await saveProduct({
        ...(existing ? { id: existing.id } : { starting_stock: Number(start) || 0 }),
        name: name.trim(),
        category: categoryValue(category, knownCats, lang),
        barcode,
        aliases: [aliases],
        unit,
        unit_price: Number(price) || 0,
        unit_cost: Number(cost) || 0,
        low_stock_alert: Number(alertAt) || 0,
        bulk_unit_name: bulkName.trim() || null,
        units_per_bulk: Number(perBulk) > 0 ? Number(perBulk) : null,
      });
    },
    onSuccess: () => {
      toast.success(t("productSaved"));
      qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{existing ? t("editProduct") : t("newProduct")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Field label={t("productName")}>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label={t("spokenNames")}>
            <Input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder={t("spokenNamesHint")} />
          </Field>
          <Field label={t("productCategory")}>
            <Input list="product-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
            <datalist id="product-categories">
              {[...new Set(knownCats.map((c) => categoryLabel(c, lang)))].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label={t("barcode")}>
            <div className="flex gap-2">
              <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} />
              <Button type="button" variant="outline" size="icon" aria-label={t("scanBarcode")} onClick={() => setScan(true)}>
                <ScanLine />
              </Button>
            </div>
            <BarcodeScanner open={scan} onClose={() => setScan(false)} onResult={onCode} />
          </Field>
          <Field label={t("unit")}>
            <Select value={unit} onValueChange={(v) => setUnit(v as ProductUnit)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_UNITS.map((u) => (
                  <SelectItem key={u} value={u}>
                    {t(unitKey(u))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("pricePerUnit")}>
              <Num value={price} onChange={setPrice} />
            </Field>
            <Field label={t("costPerUnit")}>
              <Num value={cost} onChange={setCost} />
            </Field>
            {!existing ? (
              <Field label={t("startingStock")}>
                <Num value={start} onChange={setStart} />
              </Field>
            ) : null}
            <Field label={t("lowStockAlert")}>
              <Num value={alertAt} onChange={setAlertAt} />
            </Field>
            <Field label={t("bulkUnitName")}>
              <Input value={bulkName} onChange={(e) => setBulkName(e.target.value)} />
            </Field>
            <Field label={`${t("unitsPerBulk")} (${t(unitKey(unit))})`}>
              <Num value={perBulk} onChange={setPerBulk} />
            </Field>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>
              {save.isPending ? t("loading") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RestockDialog({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const [bulk, setBulk] = useState(false);
  const [packs, setPacks] = useState("");
  const [perPack, setPerPack] = useState("");
  const [packPrice, setPackPrice] = useState("");
  const [expiry, setExpiry] = useState("");

  useEffect(() => {
    if (product) {
      setQty("");
      setCost(String(product.unit_cost));
      setNote("");
      setBulk(!!product.units_per_bulk);
      setPacks("");
      setPerPack(product.units_per_bulk ? String(product.units_per_bulk) : "");
      setPackPrice("");
      setExpiry("");
    }
  }, [product]);
  const conv = bulkToRetail(Number(packs) || 0, Number(perPack) || 0, Number(packPrice) || 0);

  const save = useMutation({
    mutationFn: async () => {
      const n = bulk ? conv.quantity : Number(qty);
      if (!product || !(n > 0)) throw new Error(t("amountRequired"));
      const uc = bulk ? conv.unitCost || null : Number(cost) || null;
      await addStock(product.id, n, uc, note.trim() || null, {
        expiry_date: expiry || null,
        bulk_qty: bulk ? Number(packs) : null,
        bulk_price: bulk ? Number(packPrice) || null : null,
      });
    },
    onSuccess: () => {
      toast.success(t("stockAdded"));
      qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });

  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {t("restock")} · {product?.name}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={bulk} onChange={(e) => setBulk(e.target.checked)} className="size-4 accent-primary" />
            {t("buyBulk")}
          </label>
          {bulk ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label={`${t("bulkCount")}${product?.bulk_unit_name ? ` (${product.bulk_unit_name})` : ""}`}>
                  <Num value={packs} onChange={setPacks} />
                </Field>
                <Field label={`${t("unitsPerBulk")}${product ? ` (${t(unitKey(product.unit))})` : ""}`}>
                  <Num value={perPack} onChange={setPerPack} />
                </Field>
                <Field label={t("pricePerBulk")}>
                  <Num value={packPrice} onChange={setPackPrice} />
                </Field>
              </div>
              <div className="rounded-xl bg-muted p-3 text-sm">
                {t("bulkResult")}: <b className="num">{conv.quantity} {product ? t(unitKey(product.unit)) : ""}</b> · {t("costPerUnit")}:{" "}
                <Money value={conv.unitCost} className="font-semibold" /> · {t("total")}: <Money value={conv.totalCost} className="font-semibold" />
              </div>
            </>
          ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`${t("incomingQty")}${product ? ` (${t(unitKey(product.unit))})` : ""}`}>
              <Num value={qty} onChange={setQty} />
            </Field>
            <Field label={t("costPerUnit")}>
              <Num value={cost} onChange={setCost} />
            </Field>
          </div>
          )}
          <Field label={t("expiryDate")}>
            <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
          <Field label={t("note")}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>
              {save.isPending ? t("loading") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Num({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="num"
    />
  );
}

function BatchDialog({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { data } = useQuery({ ...productBatchesQuery(product?.id ?? ""), enabled: !!product });
  const rows = data
    ? batchProfits(
        data.batches.map((b) => ({ id: b.id, quantity: b.quantity, unit_cost: b.unit_cost, date: b.moved_on, expiry_date: b.expiry_date })),
        data.sales,
      )
    : [];
  const u = product ? t(unitKey(product.unit)) : "";
  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {t("batchProfit")} · {product?.name}
          </DialogTitle>
        </DialogHeader>
        {!data ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noBatches")}</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="rounded-xl border bg-card p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{formatDate(r.date, lang)}</span>
                  <Money value={r.profit} signed className="font-display font-bold" />
                </div>
                <p className="num mt-1 text-xs text-muted-foreground">
                  {t("batchReceived")} {r.received} {u} · {t("batchSold")} {r.sold} · {t("batchLeft")} {r.left} · {t("costPerUnit")}{" "}
                  <Money value={r.unitCost} />
                </p>
                {r.expiry_date ? (
                  <p className="text-xs text-muted-foreground">
                    {t("expiryDate")}: {formatDate(r.expiry_date, lang, { weekday: undefined })}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
