import { useI18n, type DictKey } from "@/lib/i18n";
import type { RecordHistoryRow } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { historyLines, historyStamp } from "./RecordHistory";

const TONE: Record<string, string> = {
  created: "bg-primary/12 text-primary",
  edited: "bg-credit/20 text-foreground",
  deleted: "bg-destructive/12 text-destructive",
  reopened: "bg-credit/20 text-foreground",
};
const FIELD: Record<string, DictKey> = {
  name: "name", nickname: "nickname", phone: "phone", credit_limit: "creditLimit", archived: "archivedCustomers", credit_due_on: "creditDueDate", balance_adjustment: "balanceCorrection", reliability_override: "reliabilityTag",
  unit: "unit", unit_price: "unitPrice", unit_cost: "unitCost", kind: "accountKind", opening_balance: "openingBalance", email: "email", display_name: "name", role: "role",
  see_profit: "seeProfit", see_credit: "seeCredit", edit_stock: "editStockPrices", delete_records: "deleteRecords", record_credit: "recordCredit", export_data: "exportData",
  store_name: "storeName", address: "address", tin: "tin", business_type: "businessType", receipt_header: "receiptHeader", receipt_footer: "receiptFooter", payment_methods: "methodsTitle", statement_payment_details: "paymentDetails", show_on_statement: "printOnStatements",
  amount: "amount", category: "category", description: "description", note: "note", method: "paymentMethod", quantity: "quantity", direction: "auditDirection",
  expense_date: "date", entry_date: "date", moved_on: "date", txn_date: "date", transfer_date: "date", lent_on: "date", paid_on: "date", due_on: "creditDueDate",
  synced_at: "savedLater", needs_check: "checkWaiting",
  closing_date: "date", opening_cash: "closingOpening", expected_cash: "closingExpected", counted_cash: "closingCounted", difference: "closingDifference",
  default_credit_limit: "defaultCreditLimit", large_balance_threshold: "largeBalanceThreshold", message_shop_name: "messageShopName", sms_template: "smsTemplate", chat_template: "telegramTemplate", whatsapp_template: "whatsappTemplate", backup_frequency: "automaticBackup",
};

const WORD: Record<string, DictKey> = {
  in: "auditIn", out: "auditOut", adjust: "auditAdjust", delivery: "entryDelivery", contribution: "cash_equbContribution", payout: "cash_equbPayout", payment: "payment",
  cash: "cash", telebirr: "telebirr", bank: "bank", rent: "cat_rent", utilities: "cat_utilities", salaries: "cat_salaries", transport: "cat_transport", supplies: "cat_supplies", tax: "cat_tax", other: "cat_other",
};

/** One line of the audit log: what happened, to what, by whom and when; edits show the old and the new value. */
export function AuditEntry({ h }: { h: RecordHistoryRow }) {
  const { t, lang } = useI18n();
  const old = (h.old_row ?? {}) as Record<string, unknown>;
  const changes = old["changes"] as Record<string, [unknown, unknown]> | undefined;
  const show = (v: unknown): string => typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? historyStamp(v, lang) : v == null || v === "" ? "—" : v === true ? t("yesWord") : v === false ? t("noWord") : Array.isArray(v) ? v.map((x) => t((x === "credit" ? "creditMethod" : x) as DictKey)).join(", ") : WORD[String(v)] ? t(WORD[String(v)]!) : String(v).slice(0, 80);
  const label = typeof old["label"] === "string" ? old["label"] : "";
  return (
    <li data-action={h.action} className="rounded-2xl border bg-card p-4 shadow-soft">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <p className="min-w-0 break-words font-semibold">
          <span className={cn("mr-2 inline-block rounded-full px-2.5 py-0.5 text-sm", TONE[h.action])}>{t(`action_${h.action}` as DictKey)}</span>
          {t(`type_${h.record_type}` as DictKey)}{changes && label && h.record_type !== "settings" ? ` · ${h.record_type === "permissions" ? t(`role_${label}` as DictKey) : label}` : ""}
        </p>
        <p className="text-right text-sm text-muted-foreground">{historyStamp(h.changed_at, lang)}</p>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("recordedBy")}: {h.changed_by_name || t("ownerLabel")}</p>
      {old["checked"] === true ? <p className="mt-1 text-sm font-semibold text-profit">{t("checkConfirmed")}</p> : null}
      {old["late_entry"] === true || (!changes && old["synced_at"]) ? (
        <p className="mt-1 flex flex-wrap gap-2 text-sm font-semibold">
          {old["late_entry"] === true ? <span data-testid="late-mark" className="rounded-full bg-credit/25 px-2.5 py-0.5">{t("lateEntry")}</span> : null}
          {!changes && old["synced_at"] ? <span className="rounded-full bg-muted px-2.5 py-0.5">{t("madeAt")}: {historyStamp(old["created_at"], lang)}</span> : null}
        </p>
      ) : null}
      {changes ? (
        <ul className="mt-2 space-y-0.5">
          {Object.entries(changes).map(([k, [a, b]]) => (
            <li key={k} className="break-words"><span className="text-muted-foreground">{FIELD[k] ? t(FIELD[k]) : k}:</span> {h.action === "edited" ? <>{show(a)} → <strong>{show(b)}</strong></> : show(h.action === "deleted" ? a : b)}</li>
          ))}
        </ul>
      ) : (
        <>
          <p className="mt-2 text-xs font-semibold text-muted-foreground">{h.action === "created" ? t("auditRecord") : t("originalRecord")}</p>
          {historyLines(h.record_type, old).map((line, k) => <p key={k} className="num break-words">{line}</p>)}
        </>
      )}
    </li>
  );
}
