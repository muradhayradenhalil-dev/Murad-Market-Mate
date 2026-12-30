import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BUSINESS_TYPES, PRESET_CATEGORIES, type BusinessType } from "@/lib/business-presets";
import { useI18n } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";

export function BusinessTypeSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(shopProfileQuery());
  const current = (data?.profile?.business_type ?? "retail") as BusinessType;
  const save = useMutation({
    mutationFn: (business_type: BusinessType) => saveShopProfile({ business_type, business_type_chosen: true }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["shop_profile"] }); toast.success(t("saved")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const label = { retail: t("bizRetail"), pharmacy: t("bizPharmacy"), cafe: t("bizCafe"), restaurant: t("bizRestaurant") };
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-soft">
      <p className="font-semibold">{t("businessType")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("businessTypeHint")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {BUSINESS_TYPES.map((b) => (
          <Button key={b} variant={b === current ? "hero" : "outline"} aria-pressed={b === current} disabled={save.isPending} onClick={() => save.mutate(b)}>
            {label[b]}
          </Button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{PRESET_CATEGORIES[current].join(" · ")}</p>
    </section>
  );
}
