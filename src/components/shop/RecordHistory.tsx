import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";
import { recordHistoryQuery } from "@/lib/shop-data";

type Old = Record<string, unknown>;
const txt = (v: unknown) => (v == null ? "" : String(v));
const stamp = (iso: unknown, lang: string) =>
  iso ? new Date(String(iso)).toLocaleString(lang === "am" ? "am-ET" : "en-GB", { timeZone: "Africa/Addis_Ababa", dateStyle: "medium", timeStyle: "short" }) : "";
const itemLine = (i: Old) => `${txt(i["item_name"])} · ${txt(i["quantity_precise"] ?? i["quantity"])} × ${txt(i["unit_price"])}`;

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
        const items = Array.isArray(old["items"]) ? (old["items"] as Old[]) : [];
        const lines =
          h.record_type === "payment"
            ? [`${txt(old["amount"])} · ${txt(old["method"])} · ${txt(old["paid_on"])}`]
            : h.record_type === "sale_item"
              ? [itemLine(old)]
              : [txt(old["sale_date"]), ...items.map(itemLine)];
        return (
          <li key={h.id} data-action={h.action} className="rounded-lg border bg-card p-2.5 text-sm">
            <p className="font-semibold">
              {t(`action_${h.action}` as "action_edited")} · {t(`type_${h.record_type}` as "type_sale")}
            </p>
            <p className="text-xs text-muted-foreground">
              {h.changed_by_name || t("ownerLabel")} · {stamp(h.changed_at, lang)}
            </p>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">{t("originalRecord")}</p>
            {lines.filter(Boolean).map((l, k) => (
              <p key={k} className="num break-words">{l}</p>
            ))}
            <p className="text-xs text-muted-foreground">
              {t("recordedOn")}: {stamp(old["created_at"], lang)}
              {h.record_type !== "sale_item" ? ` · ${t("recordedBy")}: ${txt(old["recorded_by_name"]) || t("ownerLabel")}` : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
