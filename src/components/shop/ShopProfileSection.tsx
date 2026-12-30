import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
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
import { ReceiptPreview } from "./ReceiptPreview";
import { SaveBar } from "./SaveBar";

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
  const field = (k: (typeof FIELDS)[number], label: ReactNode, type = "text") => (
    <div className="space-y-1.5">
      <Label htmlFor={`sp-${k}`}>{label}</Label>
      <Input id={`sp-${k}`} type={type} maxLength={200} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} />
    </div>
  );
  const label = { retail: t("bizRetail"), pharmacy: t("bizPharmacy"), cafe: t("bizCafe"), restaurant: t("bizRestaurant"), other: t("bizOther") };
  const dirty = FIELDS.some((k) => f[k].trim() !== (p?.[k] ?? "").trim()) || f.business_type !== (p?.business_type ?? "retail");
  const optional = (text: string) => <>{text} <span className="font-normal text-muted-foreground">({t("optional")})</span></>;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(f); }}>
      <div className="space-y-5 rounded-2xl border bg-card p-4 shadow-soft">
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
      <div className="space-y-1.5">
        <Label htmlFor="sp-address">{t("address")}</Label>
        <Textarea id="sp-address" rows={3} maxLength={300} className="text-base" value={f.address} onChange={(e) => set({ address: e.target.value })} />
      </div>
      {field("tin", optional(t("tin")))}
      {(["receipt_header", "receipt_footer"] as const).map((k) => (
        <div key={k} className="space-y-1.5">
          <Label htmlFor={`sp-${k}`}>{optional(t(k === "receipt_header" ? "receiptHeader" : "receiptFooter"))}</Label>
          <Textarea id={`sp-${k}`} rows={2} maxLength={200} className="text-base" value={f[k]} onChange={(e) => set({ [k]: e.target.value })} />
        </div>
      ))}
      <p className="text-sm text-muted-foreground">{t("receiptTextHint")}</p>
      </div>
      <ReceiptPreview shop={{ ...f, message_shop_name: p?.message_shop_name ?? null }} logoUrl={data?.logoUrl ?? null} />
      <SaveBar dirty={dirty} busy={save.isPending} />
    </form>
  );
}
