import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addDays, formatDate, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function DateNav({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t, lang } = useI18n();
  const isToday = value === todayISO();
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="icon"
        aria-label={t("previousDay")}
        onClick={() => onChange(addDays(value, -1))}
      >
        <ChevronLeft />
      </Button>
      <label className="relative flex-1">
        <span className="sr-only">{t("date")}</span>
        <input
          type="date"
          value={value}
          max={todayISO()}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
        <span className="flex h-9 items-center justify-center rounded-md border bg-card px-3 text-sm font-semibold">
          {isToday ? `${t("today")} · ` : ""}
          {formatDate(value, lang)}
        </span>
      </label>
      <Button
        variant="outline"
        size="icon"
        aria-label={t("nextDay")}
        disabled={isToday}
        onClick={() => onChange(addDays(value, 1))}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
