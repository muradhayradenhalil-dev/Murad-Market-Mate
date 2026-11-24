import { formatMoney } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function Money({ value, className, signed }: { value: number; className?: string | undefined; signed?: boolean | undefined }) {
  const { lang } = useI18n();
  return (
    <span className={cn("num whitespace-nowrap", signed && (value < 0 ? "text-loss" : "text-profit"), className)}>
      {formatMoney(value, lang)}
    </span>
  );
}
