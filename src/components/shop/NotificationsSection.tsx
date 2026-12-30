import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { ALERTS, alertState, type AlertChannel, type AlertState } from "@/lib/alerts";
import { hourLabel, REMINDER_HOURS } from "@/lib/day-closing";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";
import { PushAlertsButton } from "./PushAlertsButton";
import { SaveBar } from "./SaveBar";

export function NotificationsSection() {
  const { t, lang } = useI18n();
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
  const [hourDraft, setHourDraft] = useState<number | null | undefined>(undefined);
  const save = useMutation({
    mutationFn: (s: { notifications: AlertState; closing_reminder_hour: number | null }) => saveShopProfile(s),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["shop_profile"] });
      setDraft(null);
      setHourDraft(undefined);
      toast.success(t("saved"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (error) return <p role="alert" className="text-destructive">{explainError(error, t)}</p>;
  if (!data) return <p className="text-muted-foreground">{t("loading")}</p>;
  const saved = alertState(data.profile?.notifications);
  const state = draft ?? saved;
  const savedHour = data.profile?.closing_reminder_hour ?? null;
  const hour = hourDraft === undefined ? savedHour : hourDraft;
  const dirty = hour !== savedHour || ALERTS.some((a) => state[a].push !== saved[a].push || state[a].email !== saved[a].email);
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
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate({ notifications: state, closing_reminder_hour: hour }); }}>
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
        <section className="rounded-2xl border bg-card p-4 shadow-soft">
          <h2 className="text-lg font-bold">{t("closingReminder")}</h2>
          <p className="mb-3 mt-1 text-sm text-muted-foreground">{t("closingReminderHint")}</p>
          <Select value={hour == null ? "off" : String(hour)} onValueChange={(v) => setHourDraft(v === "off" ? null : Number(v))}>
            <SelectTrigger aria-label={t("closingReminder")} className="h-12 max-w-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="off">{t("closingReminderOff")}</SelectItem>
              {REMINDER_HOURS.map((h) => <SelectItem key={h} value={String(h)}>{hourLabel(h, lang === "am")}</SelectItem>)}
            </SelectContent>
          </Select>
        </section>
        {canEmail === false ? <p className="text-sm text-muted-foreground">{t("alertEmailLater")}</p> : null}
        <SaveBar dirty={dirty} busy={save.isPending} />
      </form>
    </>
  );
}
