import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { profitDetails, type ExpenseLike, type ItemLike, type SaleLike } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Money } from "./Money";

type DetailItem = ItemLike & { id?: string; item_name: string; item_name_am?: string | null; unit?: string | null };
type DetailSale = Omit<SaleLike, "sale_items"> & { sale_items: DetailItem[] };
type DetailExpense = ExpenseLike & { id?: string; description?: string | null };

/** Rendered only by owner views; uses exactly the records behind the tapped total. */
export function ProfitDetails({ mode, onClose, day, to, sales, expenses, total }: {
  mode: "gross" | "net" | null;
  onClose: () => void;
  day: string;
  to?: string;
  sales: DetailSale[];
  expenses: DetailExpense[];
  total: number;
}) {
  const { t, lang } = useI18n();
  const details = profitDetails(sales, expenses);
  const items = sales.flatMap((sale) => sale.sale_items);
  const rounding = Math.round((total + (mode === "net" ? details.summary.expenses : 0) - details.lines.reduce((sum, line) => sum + line.profit, 0)) * 100) / 100;
  return <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="flex max-h-[90dvh] w-[calc(100%-1rem)] flex-col overflow-hidden rounded-xl p-4 sm:max-w-3xl">
      <DialogHeader className="shrink-0 pr-7 text-left">
        <DialogTitle>{t(mode === "net" ? "netProfitDetails" : "grossProfitDetails")}</DialogTitle>
        <DialogDescription>{formatDate(day, lang)}{to && to !== day ? ` – ${formatDate(to, lang)}` : ""} · {t("ownerOnly")}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto space-y-3 pr-1" data-testid="profit-detail-scroll">
        <p className="text-sm text-muted-foreground">{t("itemProfitRule")}</p>
        {details.lines.some((line) => line.costPrice === 0) && <p role="alert" className="rounded-lg border border-credit/50 bg-credit/10 p-3 text-sm">{t("zeroCostWarning")}</p>}
        {items.length === 0 ? <p className="py-4 text-muted-foreground">{t("noSales")}</p> : <ol className="space-y-2" aria-label={t("profitPerItem")}>
          {details.lines.map((line, index) => {
            const item = items[index];
            return <li key={item?.id ?? index} className="rounded-xl border bg-card p-3" data-testid="profit-detail-item">
              <h3 className="font-bold break-words">{lang === "am" ? item?.item_name_am || item?.item_name : item?.item_name}</h3>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-4">
                <div><dt className="text-muted-foreground">{t("quantity")}</dt><dd className="num font-semibold">{line.quantity} {item?.unit}</dd></div>
                <div><dt className="text-muted-foreground">{t("unitPrice")}</dt><dd><Money value={line.sellingPrice} /></dd></div>
                <div><dt className="text-muted-foreground">{t("unitCost")}</dt><dd><Money value={line.costPrice} /></dd></div>
                <div><dt className="text-muted-foreground">{t("profit")}</dt><dd><Money value={line.profit} signed className="font-bold" /></dd></div>
              </dl>
            </li>;
          })}
        </ol>}
        {rounding !== 0 && <div className="flex justify-between gap-2 text-sm"><span>{t("profitRounding")}</span><Money value={rounding} signed /></div>}
        {mode === "net" && <section className="rounded-xl border bg-muted/40 p-3 space-y-2" aria-label={t("expenses")}>
          <div className="flex justify-between gap-2 font-semibold"><h3>{t("grossProfit")}</h3><Money value={details.summary.grossProfit} signed /></div>
          <h3 className="text-sm font-bold">{t("expenses")}</h3>
          {expenses.map((expense, index) => <div key={expense.id ?? index} className="flex justify-between gap-3 text-sm"><span className="break-words">{expense.description || t("expenses")}</span><Money value={-Number(expense.amount)} /></div>)}
          <div className="flex justify-between gap-2 text-sm"><span>{t("expenses")}</span><Money value={-details.summary.expenses} /></div>
          <p className="text-xs text-muted-foreground">{t("profitHint")}</p>
        </section>}
      </div>
      <div className="shrink-0 border-t pt-3 flex items-center justify-between gap-3" data-testid="profit-detail-total">
        <span className="font-bold">{t("total")} · {t(mode === "net" ? "netProfit" : "grossProfit")}</span>
        <Money value={total} signed className="font-display text-xl font-bold" />
      </div>
    </DialogContent>
  </Dialog>;
}