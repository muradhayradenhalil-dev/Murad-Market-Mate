import { useQuery } from "@tanstack/react-query";
import { formatDateTime } from "@/lib/format";
import { useI18n, type Lang } from "@/lib/i18n";
import { recordHistoryQuery } from "@/lib/shop-data";

type Old = Record<string, unknown>;
const txt = (v: unknown) => (v == null ? "" : String(v));
export const historyStamp = (iso: unknown, lang: Lang) => (iso ? formatDateTime(String(iso), lang) : "");
const itemLine = (i: Old) => `${txt(i["item_name"])} · ${txt(i["quantity_precise"] ?? i["quantity"])} × ${txt(i["unit_price"])}`;

/** What a history entry held: a payment line, one item, or a sale's date and items. */
export function historyLines(recordType: string, old: Old) {
  const items = Array.isArray(old["items"]) ? (old["items"] as Old[]) : [];
  return (recordType === "payment"
    ? [`${txt(old["amount"])} · ${txt(old["method"])} · ${txt(old["paid_on"])}`]
    : recordType === "sale_item"
      ? [itemLine(old)]
      : [[txt(old["sale_date"]), txt(old["payment_method"])].filter(Boolean).join(" · "), ...items.map(itemLine)]
  ).filter(Boolean);
}

/** Originals of every edited or deleted sale, item and payment for one customer. */
export function RecordHistory({ customerId }: { customerId: string }) {
  const { t, lang } = useI18n();
  const { data, isPending } = useQuery(recordHistoryQuery(customerId));
  if (isPending) return <p className="mt-2 text-sm text-muted-foreground">{t("loading")}</p>;
  if (!data?.length) return <p className="mt-2 text-sm text-muted-foreground">{t("noChanges")}</p>;
  return (
    <ul className="mt-2 space-y-2">
      {data.map((h) => {
        const old = (h.old_row ?? {}) as Old;
        const lines = historyLines(h.record_type, old);
        return (
          <li key={h.id} data-action={h.action} className="rounded-lg border bg-card p-2.5 text-sm">
            <p className="font-semibold">
              {t(`action_${h.action}` as "action_edited")} · {t(`type_${h.record_type}` as "type_sale")}
            </p>
            <p className="text-xs text-muted-foreground">
              {h.changed_by_name || t("ownerLabel")} · {historyStamp(h.changed_at, lang)}
            </p>
            {old["checked"] === true ? <p className="font-semibold text-profit">{t("checkConfirmed")}</p> : null}
            <p className="mt-1 text-xs font-semibold text-muted-foreground">{t("originalRecord")}</p>
            {lines.map((l, k) => (
              <p key={k} className="num break-words">{l}</p>
            ))}
            <p className="text-xs text-muted-foreground">
              {t("recordedOn")}: {historyStamp(old["created_at"], lang)}
              {h.record_type !== "sale_item" ? ` · ${t("recordedBy")}: ${txt(old["recorded_by_name"]) || t("ownerLabel")}` : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
