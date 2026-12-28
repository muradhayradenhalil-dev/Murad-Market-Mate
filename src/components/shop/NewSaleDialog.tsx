import { getRouteApi } from "@tanstack/react-router";
import { canViewOwnerSales, canSeeCosts } from "@/lib/roles";
import { queueSale, removePendingSale } from "@/lib/pending-sales";
import { saleErrorText, saleErrorKey, isTransientSaleError } from "@/lib/sale-save-errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { searchCustomers } from "@/lib/customer-search";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { itemsCost, itemsRevenue, lineTotal, roundQuantity, roundTo, saleFromAmount, PAYMENT_METHODS, type PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { createCustomer, createSale, creditSalesQuery, customersQuery, paymentsQuery, type SaleWithItems, type Product } from "@/lib/shop-data";
import { creditLimitCheck, customerBalances, customerReliability, hasPurchaseCost } from "@/lib/finance";
import { todayISO as shopToday } from "@/lib/format";
import { formatMoney } from "@/lib/format";
import { AccountPicker } from "./AccountPicker";
import { MethodPicker } from "./MethodBadge";
import { Money } from "./Money";
import { SaleProductPicker } from "./ProductCatalog";

type Row = { id?: string; originalTotal?: number; originalQuantity?: number; originalPrice?: number; item_name: string; quantity: string; unit_price: string; unit_cost: string; product_id: string; unit: string; byAmount: boolean; amount: string; bulk: boolean; pack: string };
const emptyRow = (): Row => ({ item_name: "", quantity: "1", unit_price: "", unit_cost: "", product_id: "", unit: "", byAmount: false, amount: "", bulk: false, pack: "12" });


export function NewSaleDialog({
  open,
  onOpenChange,
  defaultDate,
  sale,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultDate: string;
  sale?: SaleWithItems;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { role, permissions, user } = getRouteApi("/_authenticated").useRouteContext();
  const [queueSaving, setQueueSaving] = useState(false);
  const [queued, setQueued] = useState(false);
  const [saveReason, setSaveReason] = useState("");

  const [requestId, setRequestId] = useState("");
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: creditSales = [] } = useQuery(creditSalesQuery());
  const { data: allPayments = [] } = useQuery(paymentsQuery());
  const [date, setDate] = useState(defaultDate);
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [customerId, setCustomerId] = useState<string>("");
  const [customerSearch, setCustomerSearch] = useState("");
  const deferredCustomerSearch = useDeferredValue(customerSearch);
  const [newCustomer, setNewCustomer] = useState("");
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState("");

  useEffect(() => {
    if (open) {
      setQueued(false); setSaveReason("");
      setRequestId(crypto.randomUUID());
      setDate(sale?.sale_date ?? defaultDate);
      setRows(sale ? sale.sale_items.map((i) => ({ ...emptyRow(), id: i.id, originalTotal: i.line_total_birr ?? lineTotal(Number(i.quantity_precise ?? i.quantity), Number(i.unit_price)), originalQuantity: Number(i.quantity_precise ?? i.quantity), originalPrice: Number(i.unit_price), item_name: i.item_name, quantity: String(i.quantity_precise ?? i.quantity), unit_price: String(i.unit_price), unit_cost: String(i.unit_cost), product_id: i.product_id ?? "", unit: i.unit ?? "" })) : [emptyRow()]);
      setMethod((sale?.payment_method as PaymentMethod) ?? "cash");
      setAccountId(sale?.account_id ?? "");
      setCustomerId(sale?.customer_id ?? "");
      setNewCustomer("");
      setNote(sale?.note ?? "");
    }
  }, [open, defaultDate, sale]);

  const parsed = rows.map((r) => {
    let quantity = roundQuantity(Number(r.quantity) || 0);
    let amountFields: { amount_birr?: number; units_per_bulk?: number; line_total_birr?: number } = {};
    if (r.byAmount) {
      try {
        const amount = Number(r.amount);
        const pack = r.bulk ? Number(r.pack) : 1;
        const computed = saleFromAmount(amount, Number(r.unit_price), pack);
        quantity = computed.quantity;
        amountFields = { amount_birr: amount, units_per_bulk: pack, line_total_birr: computed.line_total_birr };
      } catch { quantity = 0; }
    }
    if (!r.byAmount && r.originalTotal != null && quantity === r.originalQuantity && Number(r.unit_price) === r.originalPrice) amountFields = { line_total_birr: r.originalTotal };
    return {
      ...(r.id ? { id: r.id } : {}), item_name: r.item_name.trim(), quantity,
      unit_price: roundTo(Number(r.unit_price) || 0, 2), unit_cost: roundTo(Number(r.unit_cost) || 0, 2),
      product_id: r.product_id || null, unit: r.unit || null, ...amountFields,
    };
  });
  const valid = parsed.filter((r) => r.item_name && r.quantity > 0 && r.unit_price >= 0 && r.unit_price !== 0);
  const total = itemsRevenue(valid);
  const profit = total - itemsCost(valid);

  const save = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      if (valid.length !== rows.filter((r) => r.item_name.trim()).length || valid.length === 0) throw new Error(t("itemsRequired"));
      if (rows.some((r) => r.item_name.trim() && !hasPurchaseCost(r.unit_cost))) throw new Error(t("purchaseCostRequired"));
      let cid: string | null = null;
      if (method === "credit") {
        if (newCustomer.trim()) {
          const c = await createCustomer({ name: newCustomer.trim() });
          cid = c.id;
          setCustomerId(c.id); setNewCustomer("");
        } else if (customerId) {
          cid = customerId;
          const c = customers.find((x) => x.id === customerId);
          const bal = customerBalances([customerId], creditSales, allPayments, customers)[customerId]?.balance ?? 0;
          const chk = creditLimitCheck(bal - (sale?.customer_id === cid && sale.payment_method === "credit" ? itemsRevenue(sale.sale_items) : 0), c?.credit_limit, total);
          if (!chk.allowed) throw new Error(`${t("limitExceeded")} ${formatMoney(Math.max(0, chk.remaining), lang)}`);
        } else {
          throw new Error(t("customerRequired"));
        }
      }
      const input = { ...(sale ? { sale_id: sale.id } : {}), request_id: requestId, sale_date: date, payment_method: method, customer_id: cid, note: note.trim() || null, items: valid, account_id: method === "telebirr" || method === "bank" ? accountId : null };

      try { await createSale(input); } catch (e) {
        if (isTransientSaleError(e) && !sale) {
          await queueSale({ id: requestId, userId: user.id, input, createdAt: new Date().toISOString() });
          setQueued(true);
        }
        throw e;
      }
    },
    onSuccess: () => {
      toast.success(t("saleSaved"));
      qc.invalidateQueries();
      onOpenChange(false);
    },
    onError: (e) => { const reason = isTransientSaleError(e) ? t("saleConnectionProblem") : saleErrorKey(e) ? t(saleErrorKey(e)!) : saleErrorText(e); setSaveReason(reason); toast.error(reason); },
  });

  useEffect(() => {
    const saved = (e: Event) => { if ((e as CustomEvent<string>).detail === requestId) { setQueued(false); onOpenChange(false); } };
    const attempting = (e: Event) => { const d = (e as CustomEvent<{id:string;active:boolean}>).detail; if(d.id===requestId) setQueueSaving(d.active); };
    window.addEventListener("pending-sale-attempt", attempting);
    window.addEventListener("pending-sale-saved", saved);
    return () => { window.removeEventListener("pending-sale-attempt", attempting); window.removeEventListener("pending-sale-saved", saved); };
  }, [requestId, onOpenChange]);

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const pickProduct = (p: Product) => setRows((current) => {
    const row: Row = { ...emptyRow(), pack: String(p.units_per_bulk || 12), item_name: p.name, quantity: "1", unit_price: String(p.unit_price), unit_cost: String(p.unit_cost), product_id: p.id, unit: p.unit };
    const existing = current.findIndex((r) => r.product_id === p.id);
    if (existing >= 0) return current.map((r, i) => i === existing ? { ...r, quantity: String((Number(r.quantity) || 0) + 1) } : r);
    const blank = current.findIndex((r) => !r.item_name && !r.product_id);
    return blank >= 0 ? current.map((r, i) => i === blank ? row : r) : [...current, row];
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t(sale ? "editSale" : "newSale")}</DialogTitle>
        </DialogHeader>

        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {saveReason && <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{saveReason}</p>}
          {queued && <div role="status" className="rounded-lg border border-credit p-3"><p>{t("saleQueued")}</p><Button type="button" disabled={queueSaving} variant="outline" onClick={async () => { await removePendingSale(requestId); setQueued(false); setRequestId(crypto.randomUUID()); setSaveReason(""); }}>{t("cancelQueuedEdit")}</Button></div>}
          <fieldset disabled={queued || save.isPending} className="space-y-5">
          {open && <SaleProductPicker onPick={pickProduct} selectedIds={rows.map((r) => r.product_id)} />}
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="rounded-xl border bg-muted/50 p-3">
                {r.product_id && <p className="mb-2 text-xs font-semibold text-primary">{r.item_name} · {t("inventory")}</p>}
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
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("entryMode")}>
                  <Button type="button" size="sm" variant={!r.byAmount ? "default" : "outline"} aria-pressed={!r.byAmount} onClick={() => update(i, { byAmount: false })}>{t("byQuantity")}</Button>
                  <Button type="button" size="sm" variant={r.byAmount ? "default" : "outline"} aria-pressed={r.byAmount} onClick={() => update(i, { byAmount: true })}>{t("byAmount")}</Button>
                </div>
                {r.byAmount && <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t("pricingUnit")}>
                  <Button type="button" size="sm" variant={!r.bulk ? "default" : "outline"} aria-pressed={!r.bulk} onClick={() => update(i, { bulk: false, unit_price: r.bulk ? String(Number(r.unit_price) / Number(r.pack)) : r.unit_price })}>{t("singleUnit")}</Button>
                  <Button type="button" size="sm" variant={r.bulk ? "default" : "outline"} aria-pressed={r.bulk} onClick={() => update(i, { bulk: true, unit_price: !r.bulk ? String(Number(r.unit_price) * Number(r.pack)) : r.unit_price })}>{t("bulkUnit")}</Button>
                </div>}
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {r.byAmount ? <NumField label={t("receivedAmount")} value={r.amount} onChange={(v) => update(i, { amount: v })} /> : <NumField label={r.unit ? `${t("amountSold")} (${t(`unit_${r.unit}` as DictKey)})` : t("quantity")} value={r.quantity} onChange={(v) => update(i, { quantity: v })} />}
                  <NumField label={r.bulk && r.byAmount ? t("bulkSellingPrice") : t("unitPrice")} value={r.unit_price} onChange={(v) => update(i, { unit_price: v })} />
                  {canSeeCosts(permissions) && <NumField label={t("unitCost")} value={r.unit_cost} onChange={(v) => update(i, { unit_cost: v })} />}
                </div>
                {r.byAmount && r.bulk && <div className="mt-2"><NumField label={t("unitsPerBulk")} value={r.pack} onChange={(v) => update(i, { pack: v })} /></div>}
                {r.byAmount && <p className="mt-2 text-xs text-muted-foreground">{t("calculatedQuantity")}: {parsed[i]?.quantity ?? 0} {r.unit} · {t("stockPrecision")}</p>}
                <div className="mt-2 text-right text-sm text-muted-foreground">
                  = <Money value={r.byAmount ? Number(r.amount) || 0 : lineTotal(Number(r.quantity) || 0, Number(r.unit_price) || 0)} className="font-semibold text-foreground" />
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
              <Plus /> {t("addItem")}
            </Button>
          </div>

          <p className="text-sm text-muted-foreground">{t("saleStockLinkHint")}</p>
          <div className="space-y-2">
            <Label>{t("paymentMethod")}</Label>
            <MethodPicker value={method} onChange={setMethod} options={PAYMENT_METHODS} />
          </div>

          {(method === "telebirr" || method === "bank") && <AccountPicker id="sale-account" kind={method} label={t("saleAccount")} value={accountId} onChange={setAccountId} />}

          {method === "credit" ? (
            <div className="space-y-2 rounded-xl border border-credit/40 bg-credit/10 p-3">
              <Label>{t("customer")}</Label>
              {customers.length > 0 ? (() => {
                const matches = searchCustomers(customers.filter((c) => !c.archived), deferredCustomerSearch);
                return <div className="space-y-2">
                  <Input type="search" className="bg-card" aria-label={t("searchCustomers")} placeholder={t("searchCustomers")} value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} />
                  <div role="listbox" aria-label={t("customer")} className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                    {matches.length === 0 ? <p className="text-sm text-muted-foreground">{t("noMatchingCustomers")}</p> : matches.slice(0, 40).map((c) => (
                      <Button key={c.id} type="button" size="sm" role="option" aria-selected={customerId === c.id} variant={customerId === c.id ? "default" : "outline"} onClick={() => { setCustomerId(c.id); setNewCustomer(""); }}>
                        {c.name}{c.phone ? <span className="text-xs opacity-70">{c.phone}</span> : null}
                      </Button>
                    ))}
                  </div>
                </div>;
              })() : null}
              {(() => {
                const c = customers.find((x) => x.id === customerId);
                if (!c || !Number(c.credit_limit)) return null;
                const bal = customerBalances([c.id], creditSales, allPayments, customers)[c.id]?.balance ?? 0;
                const after = bal + total - (sale?.customer_id === c.id && sale.payment_method === "credit" ? itemsRevenue(sale.sale_items) : 0);
                return after >= Number(c.credit_limit) * 0.8 ? <p role="alert" className="rounded-lg border border-credit p-2 text-sm text-credit">{t("nearCreditLimit")}: <Money value={after} /> / <Money value={Number(c.credit_limit)} /></p> : null;
              })()}
              {(() => {
                const c = customers.find((x) => x.id === customerId);
                if (!c || customerReliability(c.id, creditSales, allPayments, shopToday(), c.reliability_override).tag !== "slow") return null;
                const bal = customerBalances([c.id], creditSales, allPayments, customers)[c.id]?.balance ?? 0;
                return (
                  <p role="alert" data-testid="slow-warning" className="rounded-lg border-2 border-destructive bg-destructive/10 p-2.5 text-sm font-semibold text-destructive">
                    {t("slowCustomerWarning")}
                    <span className="mt-1 block font-normal text-foreground">
                      {t("balance")}: <Money value={bal} /> · {t("limitLabel")}: {Number(c.credit_limit) > 0 ? <Money value={Number(c.credit_limit)} /> : t("noLimitSet")}
                    </span>
                  </p>
                );
              })()}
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
            {canViewOwnerSales(role, permissions.see_profit) && <div className="text-right">
              <div className="text-xs opacity-80">{t("profit")}</div>
              <Money value={profit} className="text-lg font-bold" />
            </div>}
          </div>

          </fieldset>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" variant="hero" disabled={save.isPending || queued}>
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
