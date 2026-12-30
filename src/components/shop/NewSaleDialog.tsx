import { getRouteApi } from "@tanstack/react-router";
import { canViewOwnerSales, canSeeCosts } from "@/lib/roles";
import { submitEntry, type SaleEntry, type SaleInput } from "@/lib/outbox";
import { saleErrorText, isTransientSaleError } from "@/lib/sale-save-errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { searchCustomers } from "@/lib/customer-search";
import { toast } from "sonner";
import { explainError, explainReason } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cashChange, saleStep, stepSaleQuantity, itemsCost, itemsRevenue, lineTotal, roundQuantity, roundTo, saleFromAmount, PAYMENT_METHODS, type PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { createSale, creditSalesQuery, customersQuery, paymentsQuery, type SaleWithItems, type Product } from "@/lib/shop-data";
import { creditLimitCheck, customerBalances, uncheckedPaid, customerReliability, hasPurchaseCost } from "@/lib/finance";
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
  waiting,
  late = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultDate: string;
  sale?: SaleWithItems;
  /** A sale kept on this phone that was refused and is being corrected. */
  waiting?: SaleEntry;
  /** Paper sales: the form stays open and keeps its date after each sale. */
  late?: boolean;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { role, permissions, user } = getRouteApi("/_authenticated").useRouteContext();
  const [added, setAdded] = useState(0);
  const [saveReason, setSaveReason] = useState("");

  const [requestId, setRequestId] = useState("");
  const { data: customers = [] } = useQuery(customersQuery());
  const { data: creditSales = [] } = useQuery(creditSalesQuery());
  const { data: allPayments = [] } = useQuery(paymentsQuery());
  const [date, setDate] = useState(defaultDate);
  const [rows, setRows] = useState<Row[]>([]);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [customerId, setCustomerId] = useState<string>("");
  const [customerSearch, setCustomerSearch] = useState("");
  const deferredCustomerSearch = useDeferredValue(customerSearch);
  const [newCustomer, setNewCustomer] = useState("");
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState("");
  const [received, setReceived] = useState("");

  useEffect(() => {
    if (open) {
      setSaveReason(waiting?.error ? waitingReason(waiting.error) : "");
      setAdded(0);
      setRequestId(waiting?.id ?? crypto.randomUUID());
      if (waiting) {
        const w = waiting.input;
        setDate(w.sale_date);
        setRows(w.items.map((i) => ({ ...emptyRow(), item_name: i.item_name, quantity: String(i.quantity), unit_price: String(i.unit_price), unit_cost: String(i.unit_cost), product_id: i.product_id ?? "", unit: i.unit ?? "", ...(i.amount_birr != null ? { byAmount: true, amount: String(i.amount_birr), bulk: (i.units_per_bulk ?? 1) > 1, pack: String((i.units_per_bulk ?? 1) > 1 ? i.units_per_bulk : 12) } : {}) })));
        setMethod(w.payment_method as PaymentMethod);
        setAccountId(w.account_id ?? "");
        setCustomerId(w.new_customer ? "" : w.customer_id ?? "");
        setNewCustomer(w.new_customer?.name ?? "");
        setNote(w.note ?? "");
        setReceived("");
        return;
      }
      setDate(sale?.sale_date ?? defaultDate);
      setRows(sale ? sale.sale_items.map((i) => ({ ...emptyRow(), id: i.id, originalTotal: i.line_total_birr ?? lineTotal(Number(i.quantity_precise ?? i.quantity), Number(i.unit_price)), originalQuantity: Number(i.quantity_precise ?? i.quantity), originalPrice: Number(i.unit_price), item_name: i.item_name, quantity: String(i.quantity_precise ?? i.quantity), unit_price: String(i.unit_price), unit_cost: String(i.unit_cost), product_id: i.product_id ?? "", unit: i.unit ?? "" })) : []);
      setMethod((sale?.payment_method as PaymentMethod) ?? "cash");
      setAccountId(sale?.account_id ?? "");
      setCustomerId(sale?.customer_id ?? "");
      setNewCustomer("");
      setNote(sale?.note ?? "");
      setReceived("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultDate, sale, waiting]);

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
      let person: SaleInput["new_customer"] = null;
      if (late && date > shopToday()) throw new Error(t("lateFuture"));
      if (method === "credit") {
        if (newCustomer.trim()) {
          // Saved together with the sale, so a new name works without a connection too.
          person = { id: waiting?.input.new_customer?.id ?? crypto.randomUUID(), name: newCustomer.trim() };
          cid = person.id;
        } else if (customerId) {
          cid = customerId;
          const c = customers.find((x) => x.id === customerId);
          const bal = (customerBalances([customerId], creditSales, allPayments, customers)[customerId]?.balance ?? 0) + uncheckedPaid(customerId, allPayments);
          const chk = creditLimitCheck(bal - (sale?.customer_id === cid && sale.payment_method === "credit" ? itemsRevenue(sale.sale_items) : 0), c?.credit_limit, total);
          const unchecked = uncheckedPaid(customerId, allPayments);
          if (!chk.allowed) throw new Error(`${t("limitExceeded")} ${formatMoney(Math.max(0, chk.remaining), lang)}${unchecked > 0 ? `. ${t("checkBlocks").replace("{a}", formatMoney(unchecked, lang))}` : ""}`);
        } else {
          throw new Error(t("customerRequired"));
        }
      }
      const input: SaleInput = { ...(sale ? { sale_id: sale.id } : {}), request_id: requestId, sale_date: date, payment_method: method, customer_id: cid, note: note.trim() || null, items: valid, account_id: method === "telebirr" || method === "bank" ? accountId || null : null, ...(person ? { new_customer: person } : {}), ...(late || waiting?.input.late_entry ? { late_entry: true } : {}) };
      // A change to a saved sale is not kept on the phone: the saved sale is still there.
      if (sale) { await createSale(input); return "saved" as const; }
      const label = person?.name ?? customers.find((c) => c.id === cid)?.name;
      return (await submitEntry({ kind: "sale", id: requestId, userId: user.id, createdAt: waiting?.createdAt ?? new Date().toISOString(), ...(label ? { label } : {}), input }, !!waiting)).status;
    },
    onSuccess: (state) => {
      if (state === "saved") toast.success(t("saleSaved")); else toast(t("keptOnPhone"));
      qc.invalidateQueries();
      if (!late) return onOpenChange(false);
      // Ready for the next line of the paper list: same date and payment method, nothing else.
      setAdded((n) => n + 1);
      setRequestId(crypto.randomUUID());
      setRows([]); setCustomerId(""); setNewCustomer(""); setCustomerSearch(""); setNote(""); setReceived(""); setSaveReason("");
    },
    onError: (e) => { const reason = isTransientSaleError(e) ? explainError(e, t) : waitingReason(saleErrorText(e)); setSaveReason(reason); toast.error(reason); },
  });
  function waitingReason(text: string) { return explainReason(text, t); }

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const pickProduct = (p: Product) => setRows((current) => {
    const row: Row = { ...emptyRow(), pack: String(p.units_per_bulk || 12), item_name: p.name, quantity: String(saleStep(p.unit)), unit_price: String(p.unit_price), unit_cost: String(p.unit_cost), product_id: p.id, unit: p.unit };
    const existing = current.findIndex((r) => r.product_id === p.id);
    if (existing >= 0) return current.map((r, i) => i === existing ? { ...r, quantity: String(stepSaleQuantity(r.quantity, r.unit, 1)) } : r);
    const blank = current.findIndex((r) => !r.item_name && !r.product_id);
    return blank >= 0 ? current.map((r, i) => i === blank ? row : r) : [...current, row];
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="font-display text-xl">{t(sale ? "editSale" : waiting ? "waitingFix" : late ? "lateEntry" : "newSale")}</DialogTitle>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <fieldset disabled={save.isPending} className="min-w-0 space-y-5">
          {late ? (
            <div className="space-y-2 rounded-2xl border border-credit bg-credit/15 p-3">
              <Label htmlFor="late-date" className="text-base">{t("lateDate")}</Label>
              <Input id="late-date" type="date" required max={shopToday()} value={date} onChange={(e) => setDate(e.target.value)} className="h-12 bg-card text-lg" />
              <p className="text-sm">{t("lateHint")}</p>
              {added ? <p role="status" className="font-bold">{t("lateAdded").replace("{n}", String(added))}</p> : null}
            </div>
          ) : null}
          {open && <SaleProductPicker onPick={pickProduct} picked={Object.fromEntries(rows.flatMap((r, i) => r.product_id ? [[r.product_id, `× ${parsed[i]?.quantity ?? 0}`]] : []))} />}
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="rounded-xl border bg-muted/50 p-3">
                <div className="flex items-center gap-2">
                  {r.product_id ? <p className="min-w-0 flex-1 break-words font-semibold">{r.item_name}</p> : (
                    <Input
                      aria-label={t("itemName")}
                      placeholder={t("itemName")}
                      value={r.item_name}
                      onChange={(e) => update(i, { item_name: e.target.value })}
                      className="bg-card"
                    />
                  )}
                  <Money value={r.byAmount ? Number(r.amount) || 0 : parsed[i]?.line_total_birr ?? lineTotal(Number(r.quantity) || 0, Number(r.unit_price) || 0)} className="shrink-0 font-bold" />
                  <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={t("removeItem")} onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))}>
                    <Trash2 />
                  </Button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t("entryMode")}>
                  <Button type="button" size="sm" variant={!r.byAmount ? "default" : "outline"} aria-pressed={!r.byAmount} onClick={() => update(i, { byAmount: false })}>{t("byQuantity")}</Button>
                  <Button type="button" size="sm" variant={r.byAmount ? "default" : "outline"} aria-pressed={r.byAmount} onClick={() => update(i, { byAmount: true })}>{t("byAmount")}</Button>
                </div>
                {r.byAmount && <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t("pricingUnit")}>
                  <Button type="button" size="sm" variant={!r.bulk ? "default" : "outline"} aria-pressed={!r.bulk} onClick={() => update(i, { bulk: false, unit_price: r.bulk ? String(Number(r.unit_price) / Number(r.pack)) : r.unit_price })}>{t("singleUnit")}</Button>
                  <Button type="button" size="sm" variant={r.bulk ? "default" : "outline"} aria-pressed={r.bulk} onClick={() => update(i, { bulk: true, unit_price: !r.bulk ? String(Number(r.unit_price) * Number(r.pack)) : r.unit_price })}>{t("bulkUnit")}</Button>
                </div>}
                {r.byAmount ? <div className="mt-2"><NumField label={t("receivedAmount")} value={r.amount} onChange={(v) => update(i, { amount: v })} /></div> : (
                  <div className="mt-2 flex items-end gap-2">
                    <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label={`${t("quantityLess")}: ${r.item_name}`} disabled={(Number(r.quantity) || 0) <= saleStep(r.unit)} onClick={() => update(i, { quantity: String(stepSaleQuantity(r.quantity, r.unit, -1)) })}><Minus /></Button>
                    <div className="min-w-0 flex-1"><NumField label={r.unit ? `${t("amountSold")} (${t(`unit_${r.unit}` as DictKey)})` : t("quantity")} value={r.quantity} onChange={(v) => update(i, { quantity: v })} /></div>
                    <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label={`${t("quantityMore")}: ${r.item_name}`} onClick={() => update(i, { quantity: String(stepSaleQuantity(r.quantity, r.unit, 1)) })}><Plus /></Button>
                  </div>
                )}
                {(() => {
                  const prices = (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <NumField label={r.bulk && r.byAmount ? t("bulkSellingPrice") : t("unitPrice")} value={r.unit_price} onChange={(v) => update(i, { unit_price: v })} />
                      {canSeeCosts(permissions) && <NumField label={t("unitCost")} value={r.unit_cost} onChange={(v) => update(i, { unit_cost: v })} />}
                    </div>
                  );
                  // A stock product already has its prices, so they stay folded until they need changing.
                  return r.product_id ? (
                    <details className="mt-2" open={r.bulk && r.byAmount ? true : undefined}>
                      <summary className="min-h-8 cursor-pointer text-sm font-semibold text-primary">{t("changePrice")} · <Money value={Number(r.unit_price) || 0} /></summary>
                      {prices}
                    </details>
                  ) : prices;
                })()}
                {r.byAmount && r.bulk && <div className="mt-2"><NumField label={t("unitsPerBulk")} value={r.pack} onChange={(v) => update(i, { pack: v })} /></div>}
                {r.byAmount && <p className="mt-2 text-xs text-muted-foreground">{t("calculatedQuantity")}: {parsed[i]?.quantity ?? 0} {r.unit} · {t("stockPrecision")}</p>}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
              <Plus /> {t("addItem")}
            </Button>
          </div>

          <p className="text-sm text-muted-foreground">{t("saleStockLinkHint")}</p>
          <div className="space-y-2">
            <Label>{t("paymentMethod")}</Label>
            <MethodPicker value={method} onChange={setMethod} options={permissions.record_credit || sale?.payment_method === "credit" ? PAYMENT_METHODS : PAYMENT_METHODS.filter((m) => m !== "credit")} keep={sale?.payment_method} />
          </div>

          {method === "cash" && total > 0 ? (() => {
            const r = cashChange(total, Number(received) || 0);
            return (
              <div className="rounded-xl border bg-card p-3">
                <NumField label={t("cashReceived")} value={received} onChange={setReceived} />
                {received.trim() ? (
                  <p role="status" data-testid="cash-change" className={`mt-2 flex items-baseline justify-between gap-3 text-lg font-bold ${r.missing > 0 ? "text-loss" : "text-primary"}`}>
                    <span>{t(r.missing > 0 ? "cashMissing" : "changeToGive")}</span>
                    <Money value={r.missing > 0 ? r.missing : r.change} className="text-2xl" />
                  </p>
                ) : null}
              </div>
            );
          })() : null}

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
                const bal = (customerBalances([c.id], creditSales, allPayments, customers)[c.id]?.balance ?? 0) + uncheckedPaid(c.id, allPayments);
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
            {late ? null : <div className="space-y-1.5">
              <Label htmlFor="sale-date">{t("date")}</Label>
              <Input id="sale-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>}
            <div className="space-y-1.5">
              <Label htmlFor="sale-note">{t("note")}</Label>
              <Input id="sale-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          </fieldset>
          </div>
          <div className="space-y-3 border-t bg-card px-5 py-3" data-testid="sale-footer">
          {saveReason && <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{saveReason}</p>}
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">{t("total")} · <span className="num">{valid.length}</span> {t("saleItemsCount")}</p>
              <Money value={total} className="font-display text-2xl font-bold" />
            </div>
            {canViewOwnerSales(role, permissions.see_profit) && <div className="text-right">
              <p className="text-sm text-muted-foreground">{t("profit")}</p>
              <Money value={profit} className="text-lg font-bold" />
            </div>}
          </div>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t(late && added ? "lateDone" : "cancel")}</Button>
            <Button type="submit" variant="hero" size="lg" disabled={save.isPending}>{save.isPending ? t("loading") : t(late ? "lateNext" : "save")}</Button>
          </div>
          </div>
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
