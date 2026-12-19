import type { LedgerRow } from "@/lib/finance";

export type LedgerSheetLabels = {
  customer: string;
  phone: string;
  statementDate: string;
  date: string;
  item: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  payment: string;
  balance: string;
  correction: string;
  totalPurchases: string;
  totalPaid: string;
  remainingBalance: string;
};

export type LedgerSheetInput = {
  shopName: string;
  customerName: string;
  phone: string | null;
  today: string;
  rows: LedgerRow[];
  purchases: number;
  paid: number;
  balance: number;
  labels: LedgerSheetLabels;
};

type Cell = { value: string | number; fontWeight?: "bold"; format?: string; type?: NumberConstructor | StringConstructor } | null;
const MONEY = "#,##0.00";
const bold = (value: string): Cell => ({ value, fontWeight: "bold" });
const money = (value: number, strong = false): Cell =>
  strong ? { value, type: Number, format: MONEY, fontWeight: "bold" } : { value, type: Number, format: MONEY };

export const LEDGER_SHEET_COLUMNS = [{ width: 12 }, { width: 30 }, { width: 9 }, { width: 13 }, { width: 14 }, { width: 14 }, { width: 14 }];

/**
 * A customer's ledger as spreadsheet rows: selling prices, payments and the running balance.
 * It takes only ledger rows, which carry no purchase cost or profit.
 */
export function ledgerSheetData(input: LedgerSheetInput): Cell[][] {
  const l = input.labels;
  const head: Cell[][] = [
    [bold(input.shopName)],
    [bold(l.customer), { value: input.customerName }],
    [bold(l.phone), { value: input.phone ?? "", type: String }],
    [bold(l.statementDate), { value: input.today }],
    [],
    [l.date, l.item, l.quantity, l.unitPrice, l.lineTotal, l.payment, l.balance].map(bold),
  ];
  const body = input.rows.map((r): Cell[] => {
    const date: Cell = { value: r.date ?? "" };
    if (r.kind === "item")
      return [date, { value: r.name }, { value: r.quantity, type: Number }, money(r.unitPrice), money(r.amount), null, money(r.balance)];
    if (r.kind === "payment")
      return [date, { value: r.method ? `${l.payment} · ${r.method}` : l.payment }, null, null, null, money(-r.amount), money(r.balance)];
    return [date, { value: l.correction }, null, null, money(r.amount), null, money(r.balance)];
  });
  const foot: Cell[][] = [
    [],
    [null, bold(l.totalPurchases), null, null, money(input.purchases, true)],
    [null, bold(l.totalPaid), null, null, null, money(input.paid, true)],
    [null, bold(l.remainingBalance), null, null, null, null, money(input.balance, true)],
  ];
  return [...head, ...body, ...foot];
}

export const ledgerFileName = (customerName: string, today: string) =>
  `${customerName.trim().replace(/[\\/:*?"<>|\s]+/g, "-") || "ledger"}-${today}.xlsx`;

/** Builds the .xlsx file in the browser. The spreadsheet writer loads only when an export is asked for. */
export async function buildLedgerXlsx(input: LedgerSheetInput): Promise<Blob> {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  return writeExcelFile(ledgerSheetData(input) as never, { columns: LEDGER_SHEET_COLUMNS, stickyRowsCount: 6 } as never).toBlob();
}
