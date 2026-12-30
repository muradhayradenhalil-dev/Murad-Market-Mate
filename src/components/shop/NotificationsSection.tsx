import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { ALERTS, alertState, type AlertChannel, type AlertState } from "@/lib/alerts";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";
import { PushAlertsButton } from "./PushAlertsButton";

export function NotificationsSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data, error } = useQuery(shopProfileQuery());
  // Alert emails can only be delivered to the app's own owner for now.
  const { data: canEmail } = useQuery({
    queryKey: ["can_email_alerts"],
    queryFn: async () => {
      const { data: yes, error: failed } = await supabase.rpc("is_platform_admin");
      if (failed) throw failed;
      return !!yes;
    },
  });
  const [draft, setDraft] = useState<AlertState | null>(null);
  const save = useMutation({
    mutationFn: (s: AlertState) => saveShopProfile({ notifications: s }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["shop_profile"] });
      setDraft(null);
      toast.success(t("saved"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (error) return <p role="alert" className="text-destructive">{explainError(error, t)}</p>;
  if (!data) return <p className="text-muted-foreground">{t("loading")}</p>;
  const state = draft ?? alertState(data.profile?.notifications);
  const channels: { key: AlertChannel; label: string; off: boolean }[] = [
    { key: "push", label: t("alertPush"), off: false },
    { key: "email", label: t("alertEmail"), off: !canEmail },
  ];
  return (
    <>
      <section className="rounded-2xl border bg-card p-4 shadow-soft">
        <h2 className="text-lg font-bold">{t("alertThisDevice")}</h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">{t("alertThisDeviceHint")}</p>
        <PushAlertsButton />
      </section>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(state); }}>
        {ALERTS.map((a) => (
          <fieldset key={a} className="rounded-2xl border bg-card p-4 shadow-soft">
            <legend className="sr-only">{t(`alert_${a}`)}</legend>
            <h2 aria-hidden className="text-lg font-bold">{t(`alert_${a}`)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t(`alert_${a}Hint`)}</p>
            <div className="mt-2 divide-y">
              {channels.map((c) => (
                <label key={c.key} className="flex min-h-12 items-center justify-between gap-3 font-semibold">
                  {c.label}
                  <Switch aria-label={`${t(`alert_${a}`)}: ${c.label}`} disabled={c.off} checked={!c.off && state[a][c.key]} onCheckedChange={(on) => setDraft({ ...state, [a]: { ...state[a], [c.key]: on } })} />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {canEmail === false ? <p className="text-sm text-muted-foreground">{t("alertEmailLater")}</p> : null}
        <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={save.isPending}><Save /> {save.isPending ? t("loading") : t("save")}</Button>
      </form>
    </>
  );
}
