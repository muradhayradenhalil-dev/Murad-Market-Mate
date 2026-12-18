import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { customerStatement } from "@/lib/customer-statements";
import { formatMoney } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { printBrowserReceipt } from "@/lib/print-receipt";
import { shopProfileQuery, type Customer, type SaleWithItems } from "@/lib/shop-data";

export function CustomerStatementButton({ customer, sales, paid, balance }: { customer: Customer; sales: SaleWithItems[]; paid: number; balance: number }) {
  const { t, lang } = useI18n();
  const { data: shop } = useQuery(shopProfileQuery());
  function print() {
    const statement = customerStatement(sales);
    const profile = shop?.profile;
    const rows = statement.items.map((i) => ({ label: `${i.date} · ${i.name} · ${i.quantity} × ${formatMoney(i.price, lang)}`, value: formatMoney(i.total, lang) }));
    rows.push({ label: t("total"), value: formatMoney(statement.total, lang) });
    if (customer.balance_adjustment) rows.push({ label: t("balanceCorrection"), value: formatMoney(Number(customer.balance_adjustment), lang) });
    rows.push({ label: t("paidBack"), value: formatMoney(paid, lang) }, { label: t("balance"), value: formatMoney(balance, lang) });
    const ok = printBrowserReceipt({ title: t("customerStatement"), lang, storeName: profile?.store_name || t("shopName"), logoUrl: shop?.logoUrl, contact: [profile?.address, profile?.phone].filter((v): v is string => Boolean(v)), lines: [customer.name, customer.phone || "", customer.credit_due_on ? `${t("creditDueDate")}: ${customer.credit_due_on}` : ""].filter(Boolean), rows, footer: profile?.receipt_footer || t("receiptThanks") });
    if (!ok) toast.error(t("printBlocked"));
  }
  return <Button type="button" variant="outline" size="sm" onClick={print}><Printer /> {t("customerStatement")}</Button>;
}
