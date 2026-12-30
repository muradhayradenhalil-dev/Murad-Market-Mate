import { messageShopName } from "@/lib/customer-messages";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { customerStatement, isAmharicItemName, statementAccountLines } from "@/lib/customer-statements";
import { receiptHeaderLines } from "@/lib/customer-sale-output";
import { formatMoney } from "@/lib/format";
import { useI18n, translate, type DictKey } from "@/lib/i18n";
import { printBrowserReceipt } from "@/lib/print-receipt";
import { shopProfileQuery, statementAccountsQuery, type Customer, type SaleWithItems } from "@/lib/shop-data";

export function CustomerStatementButton({
  customer,
  sales,
  paid,
  balance,
}: {
  customer: Customer;
  sales: SaleWithItems[];
  paid: number;
  balance: number;
}) {
  const { t } = useI18n();
  const am = (key: DictKey) => translate("am", key);
  const lang = "am" as const;
  const { data: shop } = useQuery(shopProfileQuery());
  const { data: accounts } = useQuery(statementAccountsQuery());
  function print() {
    const statement = customerStatement(sales);
    if (statement.items.some((i) => !isAmharicItemName(i.name))) {
      toast.error(t("customerNameNeeded"));
      return;
    }
    const rows = statement.items.map((i) => ({
      label: `${i.date} · ${i.name} · ${i.quantity} × ${formatMoney(i.price, lang)}`,
      value: formatMoney(i.total, lang),
    }));
    rows.push({ label: am("total"), value: formatMoney(statement.total, lang) });
    if (customer.balance_adjustment)
      rows.push({
        label: am("balanceCorrection"),
        value: formatMoney(Number(customer.balance_adjustment), lang),
      });
    rows.push(
      { label: am("paidBack"), value: formatMoney(paid, lang) },
      { label: am("balance"), value: formatMoney(balance, lang) },
    );
    const ok = printBrowserReceipt({
      title: am("customerStatement"),
      lang,
      storeName: messageShopName(shop?.profile),
      logoUrl: shop?.logoUrl,
      contact: receiptHeaderLines(shop?.profile),
      lines: [
        customer.name,
        customer.phone || "",
        customer.credit_due_on ? `${am("creditDueDate")}: ${customer.credit_due_on}` : "",
      ].filter(Boolean),
      rows,
      footer: [...(accounts?.length ? ["ክፍያ ለመፈጸም", ...statementAccountLines(accounts), ""] : []), shop?.profile?.receipt_footer?.trim() || am("receiptThanks")].join("\n"),
    });
    if (!ok) toast.error(t("printBlocked"));
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={print}>
      <Printer /> {t("customerStatement")}
    </Button>
  );
}
