import { explainError } from "@/lib/errors";
import { getRouteApi } from "@tanstack/react-router";
import { messageShopName } from "@/lib/customer-messages";
import { customerSaleReceipt } from "@/lib/customer-sale-output";
import { canViewOwnerSales } from "@/lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { NewSaleDialog } from "./NewSaleDialog";
import { Printer, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { itemsRevenue, saleProfit } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { printBrowserReceipt } from "@/lib/print-receipt";
import { deleteRow, shopProfileQuery, type SaleWithItems } from "@/lib/shop-data";
import { MethodBadge } from "./MethodBadge";
import { Money } from "./Money";

export function SaleCard({ sale, allowDelete }: { sale: SaleWithItems; allowDelete?: boolean }) {
  const { t } = useI18n();
  const { role, permissions } = getRouteApi("/_authenticated").useRouteContext();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const del = useMutation({
    mutationFn: () => deleteRow("sales", sale.id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const { data: shop } = useQuery(shopProfileQuery());
  const printReceipt = () => {
    try {
      const printed = printBrowserReceipt({ ...customerSaleReceipt(sale, messageShopName(shop?.profile), shop?.profile), logoUrl: shop?.logoUrl });
      if (!printed) toast.error(t("printBlocked"));
    } catch {
      toast.error(t("customerNameNeeded"));
    }
  };
  const time = new Date(sale.created_at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <article className="animate-rise rounded-xl border bg-card p-4 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button type="button" disabled={role === "viewer"} aria-label={t("editPayment")} onClick={() => setEditing(true)} className="rounded-md underline decoration-dotted underline-offset-4"><MethodBadge method={sale.payment_method} /></button>
          {sale.customers?.name ? (
            <button type="button" disabled={role === "viewer"} aria-label={t("editCustomer")} onClick={() => setEditing(true)} className="text-sm font-semibold underline decoration-dotted underline-offset-4">{sale.customers.name}</button>
          ) : null}
          <span className="text-xs text-muted-foreground">{time}</span>
          {sale.recorded_by ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {t("recordedBy")}: {sale.recorded_by_name || t("ownerLabel")}
            </span>
          ) : null}
        </div>
        <div className="text-right">
          <Money value={itemsRevenue(sale.sale_items)} className="font-display text-lg font-bold" />
          {canViewOwnerSales(role, permissions.see_profit) && (
            <div className="text-xs">
              {t("profit")} <Money value={saleProfit(sale)} signed className="font-semibold" />
            </div>
          )}
        </div>
      </div>
      <ul className="mt-3 divide-y divide-dashed border-t border-dashed text-sm">
        {sale.sale_items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 break-words">{i.item_name}</span>
            <span className="num shrink-0 text-muted-foreground">
              {Number(i.quantity_precise ?? i.quantity)} × <Money value={Number(i.unit_price)} />
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        {sale.note ? <p className="min-w-0 flex-1 basis-32 break-words text-xs text-muted-foreground">{sale.note}</p> : null}
        <div className="flex flex-wrap justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={printReceipt}>
            <Printer /> {t("printReceipt")}
          </Button>
          {role !== "viewer" && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil />{t("editSale")}</Button>}
          {allowDelete && permissions.delete_records ? (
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
      <NewSaleDialog open={editing} onOpenChange={setEditing} defaultDate={sale.sale_date} sale={sale} />
    </article>
  );
}
