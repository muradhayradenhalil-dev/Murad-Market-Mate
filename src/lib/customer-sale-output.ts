import { DEFAULT_SHOP_NAME } from "./customer-messages";
import { customerStatement, isAmharicItemName } from "./customer-statements";
import type { DebtSaleLike } from "./finance";
import { formatMoney } from "./format";
import { translate, type DictKey } from "./i18n";
import type { ReceiptDetails } from "./print-receipt";

/** The owner's own header text, one line per row. */
export const receiptHeaderLines = (p?: { receipt_header?: string | null } | null) => (p?.receipt_header ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

/** Only this explicit selling-price projection enters customer receipts or screenshots. */
export function customerSaleReceipt(
  sale: DebtSaleLike & { payment_method: string; customers?: { name: string } | null },
  shopName = DEFAULT_SHOP_NAME,
  text: { tin?: string | null; receipt_header?: string | null; receipt_footer?: string | null } | null = null,
): ReceiptDetails {
  const statement = customerStatement([sale]);
  if (statement.items.some((i) => !isAmharicItemName(i.name)))
    throw new Error("amharic_name_required");
  const t = (k: DictKey) => translate("am", k);
  const time = new Date(sale.created_at).toLocaleTimeString("am-ET", {
    timeZone: "Africa/Addis_Ababa",
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    lang: "am",
    title: t("printReceipt"),
    storeName: shopName,
    contact: [...receiptHeaderLines(text), ...(text?.tin?.trim() ? [`${t("tin")}: ${text.tin.trim()}`] : [])],
    lines: [
      `${t("date")}: ${sale.sale_date} · ${time}`,
      sale.customers?.name || t("walkInCustomer"),
      t((sale.payment_method === "credit" ? "creditMethod" : sale.payment_method) as DictKey),
    ],
    rows: [
      ...statement.items.map((i) => ({
        label: `${i.name} · ${i.quantity} × ${formatMoney(i.price, "am")}`,
        value: formatMoney(i.total, "am"),
      })),
      { label: t("total"), value: formatMoney(statement.total, "am") },
    ],
    footer: text?.receipt_footer?.trim() || t("receiptThanks"),
  };
}
