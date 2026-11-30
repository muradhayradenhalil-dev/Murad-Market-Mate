import { Banknote, CreditCard, Landmark, Smartphone } from "lucide-react";
import type { PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const methodLabelKey: Record<PaymentMethod, DictKey> = {
  cash: "cash",
  telebirr: "telebirr",
  bank: "bank",
  credit: "creditMethod",
};

export const methodIcon = {
  cash: Banknote,
  telebirr: Smartphone,
  bank: Landmark,
  credit: CreditCard,
  card: CreditCard,
} as const;

export const methodBg: Record<PaymentMethod | "card", string> = {
  cash: "bg-cash",
  telebirr: "bg-telebirr",
  bank: "bg-bank",
  credit: "bg-credit",
  card: "bg-primary",
};

export const methodText: Record<PaymentMethod, string> = {
  cash: "text-cash",
  telebirr: "text-telebirr",
  bank: "text-bank",
  credit: "text-credit",
};

export function MethodBadge({ method, className }: { method: string; className?: string }) {
  const { t } = useI18n();
  const m = (method in methodLabelKey ? method : "cash") as PaymentMethod;
  const Icon = methodIcon[m];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold text-on-method",
        methodBg[m],
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {t(methodLabelKey[m])}
    </span>
  );
}

export function MethodPicker<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: T[];
}) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map((o) => {
        const m = o as unknown as PaymentMethod;
        const Icon = methodIcon[m];
        const active = value === o;
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            aria-pressed={active}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2.5 text-sm font-semibold transition-all",
              active
                ? cn(methodBg[m], "border-transparent text-on-method shadow-soft")
                : "bg-card text-foreground hover:bg-muted",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {t(methodLabelKey[m])}
          </button>
        );
      })}
    </div>
  );
}
