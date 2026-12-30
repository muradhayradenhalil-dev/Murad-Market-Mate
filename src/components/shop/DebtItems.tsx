import { getRouteApi } from "@tanstack/react-router";
import { submitEntry } from "@/lib/outbox";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, todayISO } from "@/lib/format";
import { hasPurchaseCost, type CustomerDebtItem } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { SaleProductPicker } from "./ProductCatalog";
import { createSale, updateCreditDebtItem } from "@/lib/shop-data";
import { Money } from "./Money";

export function QuickDebtForm({ customerId }: { customerId: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(todayISO());

  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const save = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const value = Number(amount);
      if (!name.trim()) throw new Error(t("nameRequired"));
      if (!(Number(quantity) > 0)) throw new Error(t("quantity"));
      if (!(value > 0)) throw new Error(t("amountRequired"));
      if (!hasPurchaseCost(cost)) throw new Error(t("purchaseCostRequired"));
      const r = await submitEntry({ kind: "sale", id: crypto.randomUUID(), userId: user.id, createdAt: new Date().toISOString(), input: {
        sale_date: date,
        payment_method: "credit",
        customer_id: customerId,
        note: null,
        items: [{ item_name: name.trim(), quantity: Number(quantity), unit_price: value / Number(quantity), line_total_birr: value, unit_cost: Number(cost), product_id: productId || null, unit: unit || null }],
        account_id: null,
      } });
      return r.status;
    },
    onSuccess: (state) => {
      if (state === "waiting") toast(t("keptOnPhone")); else toast.success(t("debtItemSaved"));
      setName(""); setQuantity("1"); setProductId("");
      setAmount("");
      setCost("");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(e.message || t("somethingWrong")),
  });

  return (
    <form
      className="rounded-lg border bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3 className="text-sm font-semibold">{t("addDebtItem")}</h3>
      <p className="mb-3 mt-0.5 text-xs text-muted-foreground">{t("quickDebtHint")}</p>
      <SaleProductPicker picked={productId ? { [productId]: "✓" } : {}} onPick={(p) => { setProductId(p.id); setName(p.name); setUnit(p.unit); setCost(String(p.unit_cost)); setAmount(String(p.unit_price)); }} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1"><span className="text-sm">{t("quantity")}</span><Input type="number" min="0.001" step="0.001" value={quantity} onChange={(e) => setQuantity(e.target.value)} required /></label>
        <div className="space-y-1">
          <Label htmlFor={`debt-name-${customerId}`}>{t("debtItemName")}</Label>
          <Input id={`debt-name-${customerId}`} value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`debt-amount-${customerId}`}>{t("debtItemAmount")}</Label>
          <Input id={`debt-amount-${customerId}`} type="number" inputMode="decimal" min="0" step="any" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`debt-date-${customerId}`}>{t("date")}</Label>
          <Input id={`debt-date-${customerId}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`debt-cost-${customerId}`}>{t("debtPurchaseCost")}</Label>
          <Input id={`debt-cost-${customerId}`} type="number" inputMode="decimal" min="0" step="any" className="num" value={cost} onChange={(e) => setCost(e.target.value)} required />
        </div>
        <Button type="submit" variant="hero" className="self-end" disabled={save.isPending}>
          <Plus /> {save.isPending ? t("loading") : t("addDebtItem")}
        </Button>
      </div>
    </form>
  );
}

export function DebtItemsList({ items, editable = true }: { items: CustomerDebtItem[]; editable?: boolean }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");

  const save = useMutation({
    mutationFn: async ({ itemId, itemName, unitPrice }: { itemId: string; itemName: string; unitPrice: number }) => {
      if (!itemName.trim()) throw new Error(t("nameRequired"));
      if (!(unitPrice >= 0)) throw new Error(t("amountRequired"));
      await updateCreditDebtItem(itemId, itemName.trim(), unitPrice);
    },
    onSuccess: () => {
      toast.success(t("debtItemUpdated"));
      setEditingId(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(e.message || t("somethingWrong")),
  });

  function startEdit(item: CustomerDebtItem) {
    setEditingId(item.itemId);
    setEditName(item.itemName);
    setEditPrice(String(item.unitPrice));
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.itemId} className="rounded-lg border bg-background/70 p-2.5">
          {editingId === item.itemId ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate({ itemId: item.itemId, itemName: editName, unitPrice: Number(editPrice) });
              }}
            >
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <div className="space-y-1">
                  <Label htmlFor={`edit-debt-name-${item.itemId}`}>{t("debtItemName")}</Label>
                  <Input id={`edit-debt-name-${item.itemId}`} value={editName} onChange={(e) => setEditName(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`edit-debt-price-${item.itemId}`}>{t("unitPrice")}</Label>
                  <Input id={`edit-debt-price-${item.itemId}`} type="number" inputMode="decimal" min="0" step="any" className="num" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} required />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)}>{t("cancel")}</Button>
                <Button type="submit" size="sm" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
              </div>
            </form>
          ) : (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium">{item.itemName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDate(item.date, lang)} · {item.quantity} × <Money value={item.unitPrice} />
                </p>
                {item.paid > 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground">{t("paidBack")}: <Money value={item.paid} /></p>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <Money value={item.total} className="text-sm font-semibold" />
                <p className={item.remaining > 0 ? "mt-1 text-xs font-semibold text-loss" : "mt-1 text-xs font-semibold text-profit"}>
                  {item.remaining > 0 ? <>{t("remainingDebt")}: <Money value={item.remaining} /></> : t("paidInFull")}
                </p>
              </div>
              {editable ? (
                <Button type="button" variant="ghost" size="icon" className="-mr-1 -mt-1 size-8" aria-label={t("editDebtItem")} title={t("editDebtItem")} onClick={() => startEdit(item)}>
                  <Pencil />
                </Button>
              ) : null}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
