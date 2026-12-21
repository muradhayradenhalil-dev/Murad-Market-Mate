import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Money } from "./Money";

export function StatCard({
  label,
  value,
  icon: Icon,
  signed,
  tone = "default",
  onClick,
  disabled,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  signed?: boolean;
  tone?: "default" | "warn";
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-4 shadow-soft", tone === "warn" && "border-credit/50 bg-credit/10")}>
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <Icon className="size-4" aria-hidden />
        {label}
      </div>
      {onClick ? <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="mt-2 cursor-pointer rounded-md text-left underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"><Money value={value} signed={signed} className="font-display text-xl font-bold" /></button> : <Money value={value} signed={signed} className="mt-2 block font-display text-xl font-bold" />}
    </div>
  );
}
