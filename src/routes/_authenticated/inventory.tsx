import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { stockStatus } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import {
  addStock,
  deleteRow,
  PRODUCT_UNITS,
  productsQuery,
  saveProduct,
  type Product,
  type ProductUnit,
} from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => ({
    meta: [
      { title: "Stock — Murad Shop" },
      { name: "description", content: "Products, stock levels, incoming goods and low-stock alerts." },
      { property: "og:title", content: "Stock — Murad Shop" },
      { property: "og:description", content: "Products, stock levels, incoming goods and low-stock alerts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InventoryPage,
});

const unitKey = (u: string) => `unit_${u}` as DictKey;

function InventoryPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery(productsQuery());
  const [editing, setEditing] = useState<Product | null | "new">(null);
  const [restocking, setRestocking] = useState<Product | null>(null);
  const [q, setQ] = useState("");

  const list = data.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const value = data.reduce((s, p) => s + Math.max(Number(p.stock), 0) * Number(p.unit_cost), 0);
  const lowCount = data.filter((p) => stockStatus(p.stock, p.low_stock_alert) !== "ok").length;

  const del = useMutation({
    mutationFn: (id: string) => deleteRow("products", id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: () => toast.error(t("somethingWrong")),
  });

  return (
    <div>
      <PageHeader
        title={t("inventory")}
        action={
          <Button variant="hero" onClick={() => setEditing("new")}>
            <Plus /> {t("newProduct")}
          </Button>
        }
      />

      <section className="grid grid-cols-2 gap-3">
        <div className="relative overflow-hidden rounded-2xl surface-hero p-4">
          <p className="text-xs font-semibold opacity-80">{t("stockValue")}</p>
          <Money value={value} className="mt-1 block font-display text-2xl font-bold" />
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">{t("lowStock")}</p>
          <p className={`num mt-1 font-display text-2xl font-bold ${lowCount ? "text-loss" : ""}`}>{lowCount}</p>
        </div>
      </section>

      {data.length > 0 ? (
        <Input className="mt-4 bg-card" placeholder={t("searchProducts")} value={q} onChange={(e) => setQ(e.target.value)} />
      ) : null}

      <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-soft">
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{isLoading ? t("loading") : t("noProducts")}</p>
        ) : (
          <ul className="divide-y">
            {list.map((p) => {
              const st = stockStatus(p.stock, p.low_stock_alert);
              return (
                <li key={p.id} className="flex items-center gap-2 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <Money value={Number(p.unit_price)} /> / {t(unitKey(p.unit))}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`num font-display font-bold ${st !== "ok" ? "text-loss" : ""}`}>
                      {Number(p.stock)} {t(unitKey(p.unit))}
                    </p>
                    {st !== "ok" ? (
                      <p className="text-[11px] font-semibold text-loss">{t(st === "out" ? "outOfStock" : "lowStock")}</p>
                    ) : null}
                  </div>
                  <Button variant="ghost" size="icon" aria-label={t("restock")} title={t("restock")} onClick={() => setRestocking(p)}>
                    <PackagePlus />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("edit")} onClick={() => setEditing(p)}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("delete")}
                    onClick={() => window.confirm(t("confirmDelete")) && del.mutate(p.id)}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ProductDialog product={editing} onClose={() => setEditing(null)} />
      <RestockDialog product={restocking} onClose={() => setRestocking(null)} />
    </div>
  );
}

function ProductDialog({ product, onClose }: { product: Product | null | "new"; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const open = product !== null;
  const existing = product && product !== "new" ? product : null;
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<ProductUnit>("piece");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [alertAt, setAlertAt] = useState("");
  const [start, setStart] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(existing?.name ?? "");
    setUnit((existing?.unit as ProductUnit) ?? "piece");
    setPrice(existing ? String(existing.unit_price) : "");
    setCost(existing ? String(existing.unit_cost) : "");
    setAlertAt(existing ? String(existing.low_stock_alert) : "");
    setStart("");
  }, [open, existing]);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      await saveProduct({
        ...(existing ? { id: existing.id } : { starting_stock: Number(start) || 0 }),
        name: name.trim(),
        unit,
        unit_price: Number(price) || 0,
        unit_cost: Number(cost) || 0,
        low_stock_alert: Number(alertAt) || 0,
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

  useEffect(() => {
    if (product) {
      setQty("");
      setCost(String(product.unit_cost));
      setNote("");
    }
  }, [product]);

  const save = useMutation({
    mutationFn: async () => {
      const n = Number(qty);
      if (!product || !(n > 0)) throw new Error(t("amountRequired"));
      await addStock(product.id, n, Number(cost) || null, note.trim() || null);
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
          <div className="grid grid-cols-2 gap-3">
            <Field label={`${t("incomingQty")}${product ? ` (${t(unitKey(product.unit))})` : ""}`}>
              <Num value={qty} onChange={setQty} />
            </Field>
            <Field label={t("costPerUnit")}>
              <Num value={cost} onChange={setCost} />
            </Field>
          </div>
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
