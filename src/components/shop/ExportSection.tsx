import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { categoryLabel } from "@/lib/business-presets";
import { balancesSheet, buildExportXlsx, EXPORT_PARTS, expensesSheet, salesSheet, stockSheet, type ExportPart, type ExportText } from "@/lib/data-export";
import { explainError } from "@/lib/errors";
import { addDays, monthRange, todayISO } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { canSeeCosts } from "@/lib/roles";
import { creditSalesQuery, customersQuery, expensesRangeQuery, moneyAccountsQuery, paymentsQuery, productsQuery, salesRangeQuery } from "@/lib/shop-data";
import { catName } from "./ExpenseDialog";

const PART_LABEL: Record<ExportPart, DictKey> = { sales: "sales", expenses: "expenses", stock: "inventory", balances: "customerBalancesSheet" };
const PERIODS = ["exportAll", "thisMonth", "lastMonth", "chooseDates"] as const;

/** Sales, expenses, stock and customer balances as one Excel file, a page for each. */
export function ExportSection() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { permissions } = getRouteApi("/_authenticated").useRouteContext();
  const today = todayISO();
  const [parts, setParts] = useState<ExportPart[]>([...EXPORT_PARTS]);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>("exportAll");
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const dated = parts.includes("sales") || parts.includes("expenses");
  const badDates = dated && period === "chooseDates" && (!from || !to || from > to);

  const run = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const month = today.slice(0, 7);
      const range = period === "thisMonth" ? monthRange(month)
        : period === "lastMonth" ? monthRange(addDays(`${month}-01`, -1).slice(0, 7))
        : period === "chooseDates" ? { from, to } : { from: "1900-01-01", to: "9999-12-31" };
      // Always read fresh from the server, and say so when that fails, rather than exporting an older copy.
      const now = { staleTime: 0, gcTime: 0, retry: false, networkMode: "always" } as const;
      const text: ExportText = {
        labels: {
          date: t("date"), item: t("itemName"), quantity: t("quantity"), unit: t("unit"), unitPrice: t("unitPrice"), unitCost: t("unitCost"), lineTotal: t("lineTotal"),
          cost: t("exportCost"), profit: t("profit"), paymentMethod: t("paymentMethod"), customer: t("customer"), note: t("note"), total: t("total"), category: t("category"),
          description: t("description"), amount: t("amount"), account: t("account"), name: t("name"), inStock: t("inStock"), stockValue: t("stockValue"), lowStockAt: t("lowStockAlert"),
          expiry: t("expiryDate"), barcode: t("barcode"), phone: t("phone"), purchases: t("exportCreditTaken"), paid: t("totalPaid"), correction: t("balanceCorrection"), balance: t("remainingBalance"), advance: t("exportAdvance"), limit: t("limitLabel"),
        },
        sheets: { sales: t("sales"), expenses: t("expenses"), stock: t("inventory"), balances: t("customerBalancesSheet") },
        method: (m) => (["cash", "telebirr", "bank", "credit"].includes(m) ? t(m as DictKey) : m),
        unit: (u) => (["kg", "g", "piece", "liter"].includes(u) ? t(`unit_${u}` as DictKey) : u),
        category: (c) => catName(t, c),
        productCategory: (c) => categoryLabel(c, lang),
      };
      const costs = canSeeCosts(permissions);
      const make = {
        sales: async () => salesSheet(await qc.fetchQuery({ ...salesRangeQuery(range.from, range.to), ...now }), text, costs),
        expenses: async () => {
          const [rows, accounts] = await Promise.all([qc.fetchQuery({ ...expensesRangeQuery(range.from, range.to), ...now }), qc.fetchQuery({ ...moneyAccountsQuery(), ...now })]);
          return expensesSheet(rows, accounts, text);
        },
        stock: async () => stockSheet(await qc.fetchQuery({ ...productsQuery(), ...now }), text, costs),
        balances: async () => {
          const [customers, sales, payments] = await Promise.all([qc.fetchQuery({ ...customersQuery(), ...now }), qc.fetchQuery({ ...creditSalesQuery(), ...now }), qc.fetchQuery({ ...paymentsQuery(), ...now })]);
          return balancesSheet(customers, sales, payments, text);
        },
      };
      return buildExportXlsx(await Promise.all(EXPORT_PARTS.filter((p) => parts.includes(p)).map((p) => make[p]())));
    },
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `shop-records-${today}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success(t("excelReady"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-soft">
      <div>
        <h2 className="font-semibold">{t("exportTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("exportHint")}</p>
      </div>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {EXPORT_PARTS.map((p) => (
          <Label key={p} className="flex min-h-11 items-center gap-3 text-base font-normal">
            <Checkbox checked={parts.includes(p)} onCheckedChange={(on) => setParts((old) => (on === true ? [...old, p] : old.filter((x) => x !== p)))} />
            {t(PART_LABEL[p])}
          </Label>
        ))}
      </div>
      {dated && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium">{t("exportPeriod")}</legend>
          <div className="flex flex-wrap gap-2">
            {PERIODS.map((p) => <Button key={p} type="button" size="sm" variant={period === p ? "default" : "outline"} aria-pressed={period === p} onClick={() => setPeriod(p)}>{t(p)}</Button>)}
          </div>
          {period === "chooseDates" && (
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="export-from">{t("fromDate")}</Label><Input id="export-from" type="date" max={to || today} value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div><Label htmlFor="export-to">{t("toDate")}</Label><Input id="export-to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </div>
          )}
          {badDates && <p role="alert" className="text-sm text-destructive">{t("exportBadDates")}</p>}
        </fieldset>
      )}
      <Button variant="hero" className="w-full sm:w-auto" disabled={run.isPending || !parts.length || badDates} onClick={() => run.mutate()}>
        <FileSpreadsheet /> {run.isPending ? t("loading") : t("exportButton")}
      </Button>
    </section>
  );
}
