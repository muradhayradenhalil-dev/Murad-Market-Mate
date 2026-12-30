import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { shopInitial, shopProfileQuery, uploadShopLogo } from "@/lib/shop-data";

/** The shop's logo (or its first letter) with a button that saves a new picture straight away. */
export function LogoUpload() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(shopProfileQuery());
  const logo = useMutation({
    mutationFn: uploadShopLogo,
    onSuccess: () => {
      toast.success(t("logoSaved"));
      qc.invalidateQueries({ queryKey: ["shop_profile"] });
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <div className="flex items-center gap-4">
      {data?.logoUrl ? (
        <img src={data.logoUrl} alt={t("storeName")} className="size-20 shrink-0 rounded-xl border object-cover" />
      ) : (
        <div className="flex size-20 shrink-0 items-center justify-center rounded-xl surface-hero font-display text-3xl font-bold">{shopInitial(data?.profile)}</div>
      )}
      <Button asChild variant="outline" disabled={logo.isPending}>
        <label className="cursor-pointer">
          <ImageUp /> {logo.isPending ? t("loading") : t("uploadLogo")}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) logo.mutate(file);
              e.target.value = "";
            }}
          />
        </label>
      </Button>
    </div>
  );
}
