import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { itemsRevenue, saleProfit } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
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
    const esc = (v: string) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const rows = sale.sale_items
      .map((i) => `<tr><td>${esc(i.item_name)}<br><small>${Number(i.quantity)} × ${formatMoney(Number(i.unit_price), lang)}</small></td><td style="text-align:right">${formatMoney(Number(i.quantity) * Number(i.unit_price), lang)}</td></tr>`)
      .join("");
    const w = window.open("", "_blank", "width=380,height=640");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>${esc(t("printReceipt"))}</title><style>body{font-family:sans-serif;width:72mm;margin:0 auto;padding:8px;font-size:12px}h1{font-size:16px;margin:4px 0}table{width:100%;border-collapse:collapse}td{padding:3px 0;border-bottom:1px dashed #999}.c{text-align:center}img{max-width:60px;max-height:60px}</style></head><body>
<div class="c">${shop?.logoUrl ? `<img src="${shop.logoUrl}" alt="">` : ""}<h1>${esc(p?.store_name || t("shopName"))}</h1>
${p?.address ? `<div>${esc(p.address)}</div>` : ""}${p?.phone ? `<div>${esc(p.phone)}</div>` : ""}${p?.tin ? `<div>${esc(t("tin"))}: ${esc(p.tin)}</div>` : ""}</div>
<p>${esc(t("date"))}: ${sale.sale_date} ${time}<br>${sale.customers?.name ? esc(sale.customers.name) + "<br>" : ""}${esc(sale.payment_method)}</p>
<table>${rows}<tr><td><b>${esc(t("total"))}</b></td><td style="text-align:right"><b>${formatMoney(itemsRevenue(sale.sale_items), lang)}</b></td></tr></table>
<p class="c">${esc(p?.receipt_footer || t("receiptThanks"))}</p><script>window.onload=()=>{window.print()}</script></body></html>`);
    w.document.close();
  };
  const time = new Date(sale.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <article className="animate-rise rounded-xl border bg-card p-4 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <MethodBadge method={sale.payment_method} />
          {sale.customers?.name ? <span className="text-sm font-semibold">{sale.customers.name}</span> : null}
          <span className="text-xs text-muted-foreground">{time}</span>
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
              {Number(i.quantity)} × <Money value={Number(i.unit_price)} />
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
