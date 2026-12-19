import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { customerSaleReceipt } from "@/lib/customer-sale-output";
import { translate, type DictKey } from "@/lib/i18n";
import { printBrowserReceipt } from "@/lib/print-receipt";
import type { SaleWithItems } from "@/lib/shop-data";

export function CustomerSalesView({ sales }: { sales: SaleWithItems[] }) {
  const t = (key: DictKey) => translate("am", key);
  return (
    <section lang="am" className="space-y-3" aria-label={t("customerSalesView")}>
      <p className="text-sm text-muted-foreground">{t("customerSalesHelp")}</p>
      {sales.map((sale) => {
        let receipt;
        try {
          receipt = customerSaleReceipt(sale);
        } catch {
          return (
            <p key={sale.id} role="alert" className="text-sm text-destructive">
              {t("customerNameNeeded")}
            </p>
          );
        }
        return (
          <article key={sale.id} className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">{receipt.title}</h3>
            {receipt.lines.map((line, i) => (
              <p key={i} className="text-sm">
                {line}
              </p>
            ))}
            <ul className="divide-y">
              {receipt.rows.map((row, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2 text-sm">
                  <span>{row.label}</span>
                  <span>{row.value}</span>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              onClick={() => {
                if (!printBrowserReceipt(receipt)) toast.error(t("printBlocked"));
              }}
            >
              <Printer />
              {t("customerPrint")}
            </Button>
          </article>
        );
      })}
    </section>
  );
}
