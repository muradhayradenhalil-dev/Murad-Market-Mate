import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { itemsRevenue, saleProfit } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { printBrowserReceipt } from "@/lib/print-receipt";
import type { DictKey } from "@/lib/i18n";
import { deleteRow, shopProfileQuery, type SaleWithItems } from "@/lib/shop-data";
import { MethodBadge } from "./MethodBadge";
import { Money } from "./Money";

export function SaleCard({ sale, allowDelete }: { sale: SaleWithItems; allowDelete?: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: () => deleteRow("sales", sale.id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: () => toast.error(t("somethingWrong")),
  });
  const { lang } = useI18n();
  const { data: shop } = useQuery(shopProfileQuery());
  const printReceipt = () => {
    const p = shop?.profile;
    const printed = printBrowserReceipt({
      title: t("printReceipt"), lang, storeName: p?.store_name || t("shopName"), logoUrl: shop?.logoUrl,
      contact: [p?.address, p?.phone, p?.tin ? `${t("tin")}: ${p.tin}` : null].filter((v): v is string => Boolean(v)),
      lines: [`${t("date")}: ${sale.sale_date} ${time}`, sale.customers?.name || "", t((sale.payment_method === "credit" ? "creditMethod" : sale.payment_method) as DictKey), sale.note || ""].filter(Boolean),
      rows: [...sale.sale_items.map((i) => ({ label: `${i.item_name} (${Number(i.quantity_precise ?? i.quantity)} × ${formatMoney(Number(i.unit_price), lang)})`, value: formatMoney(i.line_total_birr ?? Number(i.quantity_precise ?? i.quantity) * Number(i.unit_price), lang) })), { label: t("total"), value: formatMoney(itemsRevenue(sale.sale_items), lang) }],
      footer: p?.receipt_footer || t("receiptThanks"),
    });
    if (!printed) toast.error(t("printBlocked"));
  };
  const time = new Date(sale.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <article className="animate-rise rounded-xl border bg-card p-4 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <MethodBadge method={sale.payment_method} />
          {sale.customers?.name ? <span className="text-sm font-semibold">{sale.customers.name}</span> : null}
          <span className="text-xs text-muted-foreground">{time}</span>
          {sale.recorded_by ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t("recordedBy")}: {sale.recorded_by_name || t("ownerLabel")}</span> : null}
        </div>
        <div className="text-right">
          <Money value={itemsRevenue(sale.sale_items)} className="font-display text-lg font-bold" />
          <div className="text-xs">
            {t("profit")} <Money value={saleProfit(sale)} signed className="font-semibold" />
          </div>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-dashed border-t border-dashed text-sm">
        {sale.sale_items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-1.5">
            <span className="truncate">{i.item_name}</span>
            <span className="num shrink-0 text-muted-foreground">
              {Number(i.quantity_precise ?? i.quantity)} × <Money value={Number(i.unit_price)} />
            </span>
          </li>
        ))}
      </ul>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="min-w-0 text-xs text-muted-foreground">{sale.note}</p>
          <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" onClick={printReceipt}>
            <Printer /> {t("printReceipt")}
          </Button>
          {allowDelete ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={del.isPending}
              onClick={() => {
                if (window.confirm(t("confirmDelete"))) del.mutate();
              }}
            >
              <Trash2 /> {t("delete")}
            </Button>
          ) : null}
          </div>
        </div>
    </article>
  );
}
