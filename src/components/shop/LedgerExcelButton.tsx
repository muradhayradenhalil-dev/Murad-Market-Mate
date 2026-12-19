import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { LedgerRow } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { buildLedgerXlsx, ledgerFileName } from "@/lib/ledger-excel";

/** Downloads the customer's whole ledger as an Excel file: selling prices, payments and balance only. */
export function LedgerExcelButton({
  shopName,
  customerName,
  phone,
  ledger,
}: {
  shopName: string;
  customerName: string;
  phone: string | null;
  ledger: { rows: LedgerRow[]; purchases: number; paid: number; balance: number };
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const today = todayISO();
      const blob = await buildLedgerXlsx({
        shopName,
        customerName,
        phone,
        today,
        ...ledger,
        labels: {
          customer: t("customer"),
          phone: t("phone"),
          statementDate: t("statementDate"),
          date: t("date"),
          item: t("itemName"),
          quantity: t("quantity"),
          unitPrice: t("unitPrice"),
          lineTotal: t("lineTotal"),
          payment: t("payment"),
          balance: t("balanceAfter"),
          correction: t("balanceCorrection"),
          totalPurchases: t("totalPurchases"),
          totalPaid: t("totalPaid"),
          remainingBalance: t("remainingBalance"),
        },
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = ledgerFileName(customerName, today);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success(t("excelReady"));
    } catch {
      toast.error(t("somethingWrong"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={run}>
      <FileSpreadsheet /> {busy ? t("loading") : t("exportExcel")}
    </Button>
  );
}
