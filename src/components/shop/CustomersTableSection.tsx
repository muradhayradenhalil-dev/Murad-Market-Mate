import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ChevronDown, RotateCcw } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreditOverview } from "@/hooks/use-credit-overview";
import { CUSTOMER_FILTERS, filterCustomers, type CustomerFilter } from "@/lib/customer-filters";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { normalizePhone, validPhone } from "@/lib/phone";
import { saveShopProfile, setCustomerArchived, shopProfileQuery, updateCustomer, type Customer } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { Money } from "./Money";
import { ReliabilityBadge } from "./ReliabilityBadge";
import { SaveBar } from "./SaveBar";

const SHOWN = 30;

type Draft = { name: string; phone: string; limit: string };
const start = (c: Customer): Draft => ({ name: c.name, phone: c.phone ?? "", limit: c.credit_limit ? String(c.credit_limit) : "" });
const differs = (c: Customer, d: Draft) => (Object.keys(d) as (keyof Draft)[]).some((k) => d[k].trim() !== start(c)[k].trim());

/** Settings → Customers: find a customer, then change the name, phone or limit, or archive them. One Save covers every changed customer and the default limit. */
export function CustomersTableSection() {
  const { t } = useI18n();
  const { rows, loading, error } = useCreditOverview();
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [count, setCount] = useState(SHOWN);
  const qc = useQueryClient();
  const { data: shop } = useQuery(shopProfileQuery());
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const savedLimit = String(shop?.profile?.default_credit_limit ?? 5000);
  const [typedLimit, setTypedLimit] = useState<string | null>(null);
  const limit = typedLimit ?? savedLimit;
  const limitChanged = !!shop && Number(limit) !== Number(savedLimit);
  const changed = rows.filter((r) => { const d = drafts[r.customer.id]; return d && differs(r.customer, d); });
  const save = useMutation({
    mutationFn: async () => {
      for (const { customer: c } of changed) {
        const d = drafts[c.id]!;
        if (!d.name.trim()) throw new Error(`${c.name}: ${t("nameRequired")}`);
        // A number saved long ago may stay as it is; only a changed one has to be in the right format.
        if (d.phone !== (c.phone ?? "") && !validPhone(d.phone)) throw new Error(`${c.name}: ${t("phoneInvalid")}`);
      }
      for (const { customer: c } of changed) {
        const d = drafts[c.id]!;
        await updateCustomer(c.id, { name: d.name.trim(), phone: d.phone === (c.phone ?? "") ? c.phone : normalizePhone(d.phone), credit_limit: Number(d.limit) > 0 ? Number(d.limit) : null });
      }
      if (limitChanged) await saveShopProfile({ default_credit_limit: Math.max(0, Number(limit)) });
    },
    onSuccess: async () => {
      await Promise.all(["customers", "shop_profile"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      setDrafts({});
      setTypedLimit(null);
      setOpen(null);
      toast.success(t("saved"));
    },
    // What was typed stays; the reload shows which customers were already saved.
    onError: (e) => { toast.error(explainError(e, t)); void qc.invalidateQueries({ queryKey: ["customers"] }); },
  });
  const list = filterCustomers(rows, filter, useDeferredValue(search));
  return (
    <section className="space-y-3">
      <p className="rounded-2xl border bg-card p-4 text-sm shadow-soft"><strong>{t("reliabilityTag")}:</strong> {t("reliabilityRule")}</p>
      <Input type="search" className="h-11 bg-card" aria-label={t("searchCustomers")} placeholder={t("searchCustomers")} value={search} onChange={(e) => { setSearch(e.target.value); setCount(SHOWN); }} />
      <div role="group" aria-label={t("customersTable")} className="flex flex-wrap gap-2">
        {CUSTOMER_FILTERS.map((f) => (
          <Button key={f} type="button" size="sm" variant={filter === f ? "default" : "outline"} aria-pressed={filter === f} onClick={() => { setFilter(f); setCount(SHOWN); setOpen(null); }}>{t(`custFilter_${f}`)}</Button>
        ))}
      </div>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {error ? <p role="alert" className="text-destructive">{explainError(error, t)}</p> : loading ? <p className="text-muted-foreground">{t("loading")}</p> : list.length === 0 ? (
        <p className="rounded-2xl border bg-card p-6 text-center text-muted-foreground">{t(rows.length ? "noMatchingCustomers" : "noCustomers")}</p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card shadow-soft" data-testid="customer-list">
          {list.slice(0, count).map(({ customer: c, balance, overdue, tag }) => (
            <li key={c.id}>
              <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 p-4 text-left">
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{c.name}</span>
                  {drafts[c.id] && differs(c, drafts[c.id]!) ? <span className="block text-sm font-semibold text-primary">{t("unsavedChanges")}</span> : null}
                  <span className="num block text-sm text-muted-foreground">{c.phone ?? t("noPhone")}</span>
                  <ReliabilityBadge tag={tag} />
                </span>
                <span className="text-right">
                  <Money value={balance} className={cn("block font-bold", balance > 0 && "text-loss")} />
                  <span className="block text-xs text-muted-foreground">{t("limitLabel")}: {Number(c.credit_limit) > 0 ? <Money value={Number(c.credit_limit)} /> : t("noLimitSet")}</span>
                  {overdue ? <span className="text-xs font-bold text-loss">{t("custFilter_overdue")}</span> : null}
                </span>
                <ChevronDown className={cn("size-4", open === c.id && "rotate-180")} aria-hidden />
              </button>
              {open === c.id ? <CustomerFields c={c} d={drafts[c.id] ?? start(c)} onChange={(d) => setDrafts({ ...drafts, [c.id]: d })} onDone={() => setOpen(null)} /> : null}
            </li>
          ))}
        </ul>
      )}
      {list.length > count ? <Button type="button" variant="outline" onClick={() => setCount(count + SHOWN)}>{t("showMore")} ({list.length - count})</Button> : null}
      <div className="space-y-2 rounded-2xl border bg-card p-4 shadow-soft">
        <Label htmlFor="default-credit-limit">{t("defaultCreditLimit")}</Label>
        <Input id="default-credit-limit" type="number" inputMode="decimal" min="0" step="0.01" required className="num" value={limit} onChange={(e) => setTypedLimit(e.target.value)} />
        <p className="text-sm text-muted-foreground">{t("defaultLimitHint")}</p>
      </div>
      <SaveBar dirty={changed.length > 0 || limitChanged} busy={save.isPending} />
      </form>
    </section>
  );
}

function CustomerFields({ c, d, onChange, onDone }: { c: Customer; d: Draft; onChange: (d: Draft) => void; onDone: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const archive = useMutation({
    mutationFn: () => setCustomerArchived(c.id, !c.archived),
    onSuccess: () => { toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["customers"] }); onDone(); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <div className="space-y-3 border-t bg-muted/40 p-4">
      <div className="space-y-1.5"><Label htmlFor={`cn-${c.id}`}>{t("name")}</Label><Input id={`cn-${c.id}`} className="bg-card" value={d.name} required onChange={(e) => onChange({ ...d, name: e.target.value })} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor={`cp-${c.id}`}>{t("phone")}</Label><Input id={`cp-${c.id}`} type="tel" className="num bg-card" placeholder="+251…" value={d.phone} onChange={(e) => onChange({ ...d, phone: e.target.value })} onBlur={() => d.phone !== (c.phone ?? "") && onChange({ ...d, phone: normalizePhone(d.phone) ?? "" })} /></div>
        <div className="space-y-1.5"><Label htmlFor={`cl-${c.id}`}>{t("creditLimit")}</Label><Input id={`cl-${c.id}`} type="number" inputMode="decimal" min="0" step="0.01" className="num bg-card" value={d.limit} onChange={(e) => onChange({ ...d, limit: e.target.value })} /></div>
      </div>
      <Button type="button" variant="outline" disabled={archive.isPending} onClick={() => (c.archived || window.confirm(t("custArchiveConfirm"))) && archive.mutate()}>{c.archived ? <RotateCcw /> : <Archive />} {t(c.archived ? "restoreCustomer" : "custArchive")}</Button>
    </div>
  );
}
