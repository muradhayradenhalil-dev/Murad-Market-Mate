import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";

export function DefaultLimitSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data, isPending } = useQuery(shopProfileQuery());
  const [limit, setLimit] = useState("");
  const saved = data?.profile?.default_credit_limit ?? 5000;
  useEffect(() => setLimit(String(saved)), [saved]);
  const save = useMutation({
    mutationFn: () => saveShopProfile({ default_credit_limit: Math.max(0, Number(limit)) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shop_profile"] });
      toast.success(t("saved"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <form className="space-y-3 rounded-2xl border bg-card p-4 shadow-soft" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Label htmlFor="default-credit-limit">{t("defaultCreditLimit")}</Label>
      <Input id="default-credit-limit" type="number" inputMode="decimal" min="0" step="0.01" required className="num" value={limit} onChange={(e) => setLimit(e.target.value)} />
      <p className="text-sm text-muted-foreground">{t("defaultLimitHint")}</p>
      <Button type="submit" variant="hero" disabled={isPending || save.isPending}><Save /> {t("save")}</Button>
    </form>
  );
}
