import { customerSaleReceipt } from "@/lib/customer-sale-output";
import { messageShopName } from "@/lib/customer-messages";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** A sample sale receipt, built by the same code as the printed one, with the text now on the page. */
export function ReceiptPreview({ shop, logoUrl }: { shop: { message_shop_name: string | null; store_name: string; tin: string; receipt_header: string; receipt_footer: string }; logoUrl: string | null }) {
  const { t } = useI18n();
  const item = (id: string, item_name: string, quantity: number, unit_price: number) => ({ id, created_at: "", item_name, quantity, unit_price, unit_cost: 0 });
  const r = customerSaleReceipt(
    { id: "sample", created_at: `${todayISO()}T08:30:00Z`, sale_date: todayISO(), customer_id: null, payment_method: "cash", sale_items: [item("1", "ስኳር", 2, 110), item("2", "ሻማ", 3, 30)] },
    messageShopName(shop),
    shop,
  );
  return (
    <section aria-label={t("receiptPreview")} className="rounded-2xl bg-muted p-4">
      <h2 className="text-lg font-bold">{t("receiptPreview")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("receiptPreviewHint")}</p>
      <div lang="am" data-testid="receipt-preview" className="mx-auto mt-3 max-w-72 break-words border bg-card p-4 text-sm shadow-soft">
        <div className="text-center">
          {logoUrl ? <img src={logoUrl} alt="" className="mx-auto size-14 object-contain" /> : null}
          <p className="mt-1 text-lg font-bold">{r.storeName}</p>
          {r.contact.map((l, i) => <p key={i}>{l}</p>)}
        </div>
        <p className="mt-3 font-bold">{r.title}</p>
        {r.lines.map((l) => <p key={l}>{l}</p>)}
        <dl className="mt-2">
          {r.rows.map((row) => <div key={row.label} className="flex justify-between gap-3 border-b border-dashed py-1.5"><dt className="min-w-0">{row.label}</dt><dd className="num shrink-0">{row.value}</dd></div>)}
        </dl>
        <p className="mt-3 whitespace-pre-line text-center">{r.footer}</p>
      </div>
    </section>
  );
}
