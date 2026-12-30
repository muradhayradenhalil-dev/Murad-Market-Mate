import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import type { PeriodSearch } from "@/lib/product-period";

export function PeriodPicker({ value, range, today, onChange }: { value: PeriodSearch; range: { from: string; to: string }; today: string; onChange: (p: PeriodSearch) => void }) {
  const { t } = useI18n();
  const current = value.period ?? "30";
  const options = [["7", "period7"], ["30", "period30"], ["365", "period12m"], ["custom", "periodCustom"]] as const;
  return (
    <div className="space-y-3">
      <div role="group" aria-label={t("choosePeriod")} className="grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-4">
        {options.map(([key, label]) => (
          <Button key={key} type="button" variant={current === key ? "default" : "outline"} aria-pressed={current === key} onClick={() => onChange(key === "custom" ? { period: key, ...range } : { period: key })}>
            {t(label)}
          </Button>
        ))}
      </div>
      {current === "custom" ? (
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <div className="min-w-0 space-y-1"><Label htmlFor="period-from">{t("fromDate")}</Label><Input id="period-from" type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && onChange({ period: "custom", from: e.target.value, to: range.to })} /></div>
          <div className="min-w-0 space-y-1"><Label htmlFor="period-to">{t("toDate")}</Label><Input id="period-to" type="date" value={range.to} min={range.from} max={today} onChange={(e) => e.target.value && onChange({ period: "custom", from: range.from, to: e.target.value })} /></div>
        </div>
      ) : null}
    </div>
  );
}
