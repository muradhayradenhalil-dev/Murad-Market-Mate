import { explainError } from "@/lib/errors";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Plus, Trash2, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { MethodBadge, MethodPicker } from "@/components/shop/MethodBadge";
import { AccountPicker } from "@/components/shop/AccountPicker";
import { Money } from "@/components/shop/Money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { RECEIVE_METHODS, supplierBalances, type ReceiveMethod } from "@/lib/finance";
import { formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { addSupplierEntry, deleteRow, productsQuery, supplierEntriesQuery, suppliersQuery, type Supplier } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => ({
    meta: [
      { title: "Suppliers — Murad Market Mate" },
      { name: "description", content: "Track supplier deliveries, payments and what you still owe." },
      { property: "og:title", content: "Suppliers — Murad Market Mate" },
      { property: "og:description", content: "Track supplier deliveries, payments and what you still owe." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SuppliersPage,
});

function SuppliersPage() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { data: suppliers = [], isLoading } = useQuery(suppliersQuery());
  const { data: entries = [] } = useQuery(supplierEntriesQuery());
  const { data: products = [] } = useQuery(productsQuery());
  const balances = useMemo(() => supplierBalances(entries), [entries]);
  const totalOwed = [...balances.values()].reduce((s, b) => s + Math.max(b.balance, 0), 0);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [entryKind, setEntryKind] = useState<"delivery" | "payment" | null>(null);
  const current = suppliers.find((s) => s.id === selected) ?? null;
  const productName = new Map(products.map((p) => [p.id, p.name]));

  const del = useMutation({
    mutationFn: (a: { table: "suppliers" | "supplier_entries"; id: string }) => deleteRow(a.table, a.id),
    onSuccess: (_d, a) => {
      toast.success(t("deleted"));
      if (a.table === "suppliers") setSelected(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <div>
      <PageHeader
        title={t("suppliers")}
        subtitle={t("suppliersSub")}
        action={
          <Button variant="hero" size="lg" onClick={() => setAdding(true)}>
            <Plus /> {t("addSupplier")}
          </Button>
        }
      />
      <div className="relative mb-5 max-w-sm overflow-hidden rounded-2xl surface-hero p-5">
        <p className="text-sm font-semibold opacity-80">{t("totalOwedSuppliers")}</p>
        <Money value={totalOwed} className="mt-1 block font-display text-3xl font-bold" />
        <div className="tibeb absolute inset-x-0 bottom-0" aria-hidden />
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">
          {suppliers.length === 0 ? (
            <li className="p-8 text-center text-sm text-muted-foreground">{isLoading ? t("loading") : t("noSuppliers")}</li>
          ) : (
            suppliers.map((s) => {
              const b = balances.get(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(s.id)}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 text-left hover:bg-muted ${selected === s.id ? "bg-secondary" : ""}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{s.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{s.phone ?? ""}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-xs text-muted-foreground">{t("supplierOwed")}</span>
                      <Money value={b?.balance ?? 0} className="font-display font-bold" />
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        {current ? (
          <section className="rounded-2xl border bg-card p-4 shadow-soft">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-xl font-bold">{current.name}</h2>
                {current.phone ? <p className="text-sm text-muted-foreground">{current.phone}</p> : null}
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("delete")}
                onClick={() => window.confirm(t("confirmDelete")) && del.mutate({ table: "suppliers", id: current.id })}
              >
                <Trash2 />
              </Button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
              {(
                [
                  ["supplierDelivered", balances.get(current.id)?.delivered ?? 0],
                  ["supplierPaid", balances.get(current.id)?.paid ?? 0],
                  ["supplierOwed", balances.get(current.id)?.balance ?? 0],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-muted/60 p-2">
                  <p className="text-xs text-muted-foreground">{t(k)}</p>
                  <Money value={v} className="font-bold" />
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="hero" onClick={() => setEntryKind("delivery")}>
                <PackagePlus /> {t("recordDelivery")}
              </Button>
              <Button variant="outline" onClick={() => setEntryKind("payment")}>
                <Wallet /> {t("recordSupplierPayment")}
              </Button>
            </div>
            <h3 className="mt-5 mb-2 font-bold">{t("deliveryHistory")}</h3>
            <ul className="divide-y rounded-xl border">
              {entries.filter((e) => e.supplier_id === current.id).length === 0 ? (
                <li className="p-4 text-center text-sm text-muted-foreground">{t("noEntries")}</li>
              ) : (
                entries
                  .filter((e) => e.supplier_id === current.id)
                  .map((e) => (
                    <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 p-3">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {e.kind === "delivery" ? t("entryDelivery") : t("entryPayment")}
                          {e.product_id && productName.get(e.product_id) ? ` · ${productName.get(e.product_id)} × ${Number(e.quantity)}` : ""}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {formatDate(e.entry_date, lang)}
                          {e.note ? ` · ${e.note}` : ""}
                        </p>
                      </div>
                      <span className="text-right">
                        {e.method ? <MethodBadge method={e.method} className="mb-1" /> : null}
                        <Money value={e.kind === "payment" ? -Number(e.amount) : Number(e.amount)} className="block font-bold" />
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("delete")}
                        onClick={() => window.confirm(t("confirmDelete")) && del.mutate({ table: "supplier_entries", id: e.id })}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))
              )}
            </ul>
          </section>
        ) : null}
      </div>

      <SupplierDialog open={adding} onOpenChange={setAdding} onSaved={(s) => setSelected(s.id)} />
      {current && entryKind ? (
        <EntryDialog supplier={current} kind={entryKind} products={products} onClose={() => setEntryKind(null)} />
      ) : null}
    </div>
  );
}

function SupplierDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved: (s: Supplier) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      const { data, error } = await supabase
        .from("suppliers")
        .insert({ name: name.trim(), phone: phone.trim() || null, note: note.trim() || null })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["suppliers"] });
      setName("");
      setPhone("");
      setNote("");
      onSaved(s);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("addSupplier")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="s-name">{t("name")}</Label>
            <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-phone">{t("phone")}</Label>
            <Input id="s-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-note">{t("note")}</Label>
            <Input id="s-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EntryDialog({
  supplier,
  kind,
  products,
  onClose,
}: {
  supplier: Supplier;
  kind: "delivery" | "payment";
  products: { id: string; name: string; unit: string }[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<ReceiveMethod>("cash");
  const [productId, setProductId] = useState("none");
  const [qty, setQty] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState("");
  const save = useMutation({
    mutationFn: () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error(t("amountRequired"));
      const linked = kind === "delivery" && productId !== "none";
      if (linked && !(Number(qty) > 0)) throw new Error(t("quantityAboveZero"));
      return addSupplierEntry({
        supplier_id: supplier.id,
        kind,
        amount: value,
        method: kind === "payment" ? method : null,
        product_id: linked ? productId : null,
        quantity: linked && Number(qty) > 0 ? Number(qty) : null,
        entry_date: date,
        note: note.trim() || null,
        account_id: kind === "payment" && (method === "telebirr" || method === "bank") ? accountId || null : null,
      });
    },
    onSuccess: () => {
      toast.success(t("save"));
      qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {kind === "delivery" ? t("recordDelivery") : t("recordSupplierPayment")} · {supplier.name}
          </DialogTitle>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="se-amount">{kind === "delivery" ? t("deliveryValue") : t("amount")}</Label>
            <Input id="se-amount" type="number" inputMode="decimal" min="0" step="any" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          {kind === "delivery" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("linkProduct")}</Label>
                <Select value={productId} onValueChange={setProductId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("noProduct")}</SelectItem>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {productId !== "none" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="se-qty">{t("quantity")}</Label>
                  <Input id="se-qty" type="number" inputMode="decimal" min="0" step="any" className="num" value={qty} onChange={(e) => setQty(e.target.value)} />
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              <Label>{t("paidWith")}</Label>
              <MethodPicker value={method} onChange={setMethod} options={RECEIVE_METHODS} />
              {(method === "telebirr" || method === "bank") && <AccountPicker id="se-account" kind={method} label={t("paidFromAccount")} value={accountId} onChange={setAccountId} />}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="se-date">{t("date")}</Label>
            <Input id="se-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="se-note">{t("note")}</Label>
            <Input id="se-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
