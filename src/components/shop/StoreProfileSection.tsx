import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { LogoUpload } from "./LogoUpload";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";

export function StoreProfileSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(shopProfileQuery());
  const p = data?.profile;
  const [f, setF] = useState({ store_name: "", address: "", phone: "", tin: "", receipt_footer: "" });
  useEffect(() => {
    setF({ store_name: p?.store_name ?? "", address: p?.address ?? "", phone: p?.phone ?? "", tin: p?.tin ?? "", receipt_footer: p?.receipt_footer ?? "" });
  }, [p]);
  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ["shop_profile"] });
  };
  const save = useMutation({
    mutationFn: () => saveShopProfile(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]))),
    onSuccess: () => done(t("equbSaved")),
    onError: (e) => toast.error(explainError(e, t)),
  });
  const field = (k: keyof typeof f, label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`sp-${k}`}>{label}</Label>
      <Input id={`sp-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-soft">
      <p className="font-semibold">{t("storeDetails")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("storeDetailsHint")}</p>
      <div className="mt-4"><LogoUpload /></div>
      <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {field("store_name", t("storeName"))}
        {field("phone", t("phone"))}
        {field("address", t("address"))}
        {field("tin", t("tin"))}
        <div className="md:col-span-2">{field("receipt_footer", t("receiptFooter"))}</div>
        {(!f.tin.trim() || !f.receipt_footer.trim()) && <p role="status" className="text-sm text-credit md:col-span-2">{t("receiptDetailsReminder")}</p>}
        <div className="md:col-span-2">
          <Button type="submit" variant="hero" disabled={save.isPending}>
            <Save /> {t("save")}
          </Button>
        </div>
      </form>
    </section>
  );
}
