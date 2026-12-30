import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BUSINESS_TYPES, type BusinessType } from "@/lib/business-presets";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";
import { LogoUpload } from "./LogoUpload";

const FIELDS = ["store_name", "phone", "address", "tin", "receipt_header", "receipt_footer"] as const;
type Form = Record<(typeof FIELDS)[number], string> & { business_type: BusinessType };

export function ShopProfileSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(shopProfileQuery());
  const p = data?.profile;
  const [f, setF] = useState<Form | null>(null);
  useEffect(() => {
    // Typed changes stay when the details reload, for example after a new logo.
    if (data) setF((old) => old ?? { ...(Object.fromEntries(FIELDS.map((k) => [k, p?.[k] ?? ""])) as Record<(typeof FIELDS)[number], string>), business_type: (p?.business_type ?? "retail") as BusinessType });
  }, [data, p]);
  const save = useMutation({
    mutationFn: (v: Form) => saveShopProfile({ ...Object.fromEntries(FIELDS.map((k) => [k, v[k].trim() || null])), business_type: v.business_type, business_type_chosen: true }),
    onSuccess: () => { toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["shop_profile"] }); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (!f) return <p className="text-muted-foreground">{t("loading")}</p>;
  const set = (patch: Partial<Form>) => setF({ ...f, ...patch });
  const field = (k: (typeof FIELDS)[number], label: string, type = "text") => (
    <div className="space-y-1.5">
      <Label htmlFor={`sp-${k}`}>{label}</Label>
      <Input id={`sp-${k}`} type={type} maxLength={200} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} />
    </div>
  );
  const label = { retail: t("bizRetail"), pharmacy: t("bizPharmacy"), cafe: t("bizCafe"), restaurant: t("bizRestaurant") };
  return (
    <form className="space-y-5 rounded-2xl border bg-card p-4 shadow-soft" onSubmit={(e) => { e.preventDefault(); save.mutate(f); }}>
      <LogoUpload />
      {field("store_name", t("storeName"))}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t("businessType")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {BUSINESS_TYPES.map((b) => (
            <Button key={b} type="button" className="h-11" variant={b === f.business_type ? "default" : "outline"} aria-pressed={b === f.business_type} onClick={() => set({ business_type: b })}>{label[b]}</Button>
          ))}
        </div>
      </fieldset>
      {field("phone", t("phone"), "tel")}
      {field("address", t("address"))}
      {field("tin", t("tin"))}
      {(["receipt_header", "receipt_footer"] as const).map((k) => (
        <div key={k} className="space-y-1.5">
          <Label htmlFor={`sp-${k}`}>{t(k === "receipt_header" ? "receiptHeader" : "receiptFooter")}</Label>
          <Textarea id={`sp-${k}`} rows={2} maxLength={200} className="text-base" value={f[k]} onChange={(e) => set({ [k]: e.target.value })} />
        </div>
      ))}
      <p className="text-sm text-muted-foreground">{t("receiptTextHint")}</p>
      <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={save.isPending}><Save /> {save.isPending ? t("loading") : t("save")}</Button>
    </form>
  );
}
