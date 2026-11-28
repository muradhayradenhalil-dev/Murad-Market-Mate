import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { itemsCost, itemsRevenue, lineTotal, PAYMENT_METHODS, type PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { createCustomer, createSale, creditSalesQuery, customersQuery, paymentsQuery, productsQuery } from "@/lib/shop-data";
import { creditLimitCheck, customerBalances } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { MethodPicker } from "./MethodBadge";
import { Money } from "./Money";

type Row = { item_name: string; quantity: string; unit_price: string; unit_cost: string; product_id: string; unit: string };
const emptyRow = (): Row => ({ item_name: "", quantity: "1", unit_price: "", unit_cost: "", product_id: "", unit: "" });
const FREE = "__free";

export function NewSaleDialog({
  open,
  onOpenChange,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultDate: string;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: products = [] } = useQuery(productsQuery());
  const { data: creditSales = [] } = useQuery(creditSalesQuery());
  const { data: allPayments = [] } = useQuery(paymentsQuery());
  const [date, setDate] = useState(defaultDate);
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [customerId, setCustomerId] = useState<string>("");
  const [newCustomer, setNewCustomer] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (open) {
      setDate(defaultDate);
      setRows([emptyRow()]);
      setMethod("cash");
      setCustomerId("");
      setNewCustomer("");
      setNote("");
    }
  }, [open, defaultDate]);

  const parsed = rows.map((r) => ({
    item_name: r.item_name.trim(),
    quantity: Number(r.quantity) || 0,
    unit_price: Number(r.unit_price) || 0,
    unit_cost: Number(r.unit_cost) || 0,
    product_id: r.product_id || null,
    unit: r.unit || null,
  }));
  const valid = parsed.filter((r) => r.item_name && r.quantity > 0 && r.unit_price >= 0 && r.unit_price !== 0);
  const total = itemsRevenue(valid);
  const profit = total - itemsCost(valid);

  const save = useMutation({
    mutationFn: async () => {
      if (valid.length === 0) throw new Error(t("itemsRequired"));
      let cid: string | null = null;
      if (method === "credit") {
        if (newCustomer.trim()) {
          const c = await createCustomer({ name: newCustomer.trim() });
          cid = c.id;
        } else if (customerId) {
          cid = customerId;
          const c = customers.find((x) => x.id === customerId);
          const bal = customerBalances([customerId], creditSales, allPayments)[customerId]?.balance ?? 0;
          const chk = creditLimitCheck(bal, c?.credit_limit, total);
          if (!chk.allowed) throw new Error(`${t("limitExceeded")} ${formatMoney(Math.max(0, chk.remaining), lang)}`);
        } else {
          throw new Error(t("customerRequired"));
        }
      }
      await createSale({ sale_date: date, payment_method: method, customer_id: cid, note: note.trim() || null, items: valid });
    },
    onSuccess: () => {
      toast.success(t("saleSaved"));
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("newSale")}</DialogTitle>
        </DialogHeader>

        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="rounded-xl border bg-muted/50 p-3">
                {products.length > 0 ? (
                  <Select
                    value={r.product_id || FREE}
                    onValueChange={(v) => {
                      if (v === FREE) return update(i, { product_id: "", unit: "" });
                      const p = products.find((x) => x.id === v);
                      if (p)
                        update(i, {
                          product_id: p.id,
                          unit: p.unit,
                          item_name: p.name,
                          unit_price: String(p.unit_price),
                          unit_cost: String(p.unit_cost),
                        });
                    }}
                  >
                    <SelectTrigger className="mb-2 bg-card" aria-label={t("pickProduct")}>
                      <SelectValue placeholder={t("pickProduct")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={FREE}>{t("freeItem")}</SelectItem>
                      {products.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} · {Number(p.stock)} {t(`unit_${p.unit}` as DictKey)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={t("itemName")}
                    placeholder={t("itemName")}
                    value={r.item_name}
                    onChange={(e) => update(i, { item_name: e.target.value })}
                    className="bg-card"
                  />
                  {rows.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("removeItem")}
                      onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <NumField label={r.unit ? `${t("amountSold")} (${t(`unit_${r.unit}` as DictKey)})` : t("quantity")} value={r.quantity} onChange={(v) => update(i, { quantity: v })} />
                  <NumField label={t("unitPrice")} value={r.unit_price} onChange={(v) => update(i, { unit_price: v })} />
                  <NumField label={t("unitCost")} value={r.unit_cost} onChange={(v) => update(i, { unit_cost: v })} />
                </div>
                <div className="mt-2 text-right text-sm text-muted-foreground">
                  = <Money value={lineTotal(Number(r.quantity) || 0, Number(r.unit_price) || 0)} className="font-semibold text-foreground" />
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
              <Plus /> {t("addItem")}
            </Button>
          </div>

          <div className="space-y-2">
            <Label>{t("paymentMethod")}</Label>
            <MethodPicker value={method} onChange={setMethod} options={PAYMENT_METHODS} />
          </div>

          {method === "credit" ? (
            <div className="space-y-2 rounded-xl border border-credit/40 bg-credit/10 p-3">
              <Label>{t("customer")}</Label>
              {customers.length > 0 ? (
                <Select value={customerId} onValueChange={(v) => { setCustomerId(v); setNewCustomer(""); }}>
                  <SelectTrigger className="bg-card">
                    <SelectValue placeholder={t("chooseCustomer")} />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Input
                placeholder={t("orNewCustomer")}
                value={newCustomer}
                onChange={(e) => { setNewCustomer(e.target.value); if (e.target.value) setCustomerId(""); }}
                className="bg-card"
              />
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sale-date">{t("date")}</Label>
              <Input id="sale-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sale-note">{t("note")}</Label>
              <Input id="sale-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl surface-hero px-4 py-3">
            <div>
              <div className="text-xs opacity-80">{t("total")}</div>
              <Money value={total} className="font-display text-2xl font-bold" />
            </div>
            <div className="text-right">
              <div className="text-xs opacity-80">{t("profit")}</div>
              <Money value={profit} className="text-lg font-bold" />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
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

function NumField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold text-muted-foreground">{label}</span>
      <Input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="num bg-card"
      />
    </label>
  );
}
