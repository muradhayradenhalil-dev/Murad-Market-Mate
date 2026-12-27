import { explainError } from "@/lib/errors";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RELIABILITY_TAGS, type Reliability, type ReliabilityTag } from "@/lib/finance";
import { useI18n } from "@/lib/i18n";
import { setReliabilityOverride } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

const TONE: Record<ReliabilityTag, string> = {
  reliable: "border-profit bg-profit/15 text-profit",
  regular: "border-credit bg-credit/30 text-foreground",
  slow: "border-destructive bg-destructive/15 text-destructive",
};
const DOT: Record<ReliabilityTag, string> = { reliable: "bg-profit", regular: "bg-credit", slow: "bg-destructive" };

/** Small coloured badge: Reliable (green), Regular (yellow), Slow (red). */
export function ReliabilityBadge({ tag, className }: { tag: ReliabilityTag; className?: string }) {
  const { t } = useI18n();
  return (
    <span data-tag={tag} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold", TONE[tag], className)}>
      <span className={cn("size-1.5 rounded-full", DOT[tag])} aria-hidden />
      {t(`tag_${tag}`)}
    </span>
  );
}

/** Lets the owner replace the automatic tag, or go back to it. */
export function ReliabilityPicker({ customerId, reliability }: { customerId: string; reliability: Reliability }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (tag: ReliabilityTag | null) => setReliabilityOverride(customerId, tag),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customers"] });
      toast.success(t("saved"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <div role="group" aria-label={t("reliabilityTag")} className="mt-4">
      <p className="text-sm font-semibold">{t("reliabilityTag")}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={reliability.manual ? "outline" : "default"} aria-pressed={!reliability.manual} disabled={save.isPending} onClick={() => save.mutate(null)}>
          {t("tagAuto")} · {t(`tag_${reliability.auto}`)}
        </Button>
        {RELIABILITY_TAGS.map((tag) => {
          const on = reliability.manual && reliability.tag === tag;
          return (
            <Button key={tag} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} disabled={save.isPending} onClick={() => save.mutate(tag)}>
              {t(`tag_${tag}`)}
            </Button>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t("reliabilityHint")}</p>
    </div>
  );
}
