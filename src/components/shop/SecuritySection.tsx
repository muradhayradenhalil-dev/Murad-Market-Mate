import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { enablePush } from "@/lib/push";

export function SecuritySection() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, error } = useQuery({
    queryKey: ["my_devices"],
    queryFn: async () => {
      const { data: rows, error: failed } = await supabase.rpc("my_devices");
      if (failed) throw failed;
      return rows;
    },
  });
  const out = useMutation({
    mutationFn: async (scope: "others" | "global") => {
      // A signed-out phone must stop getting alerts with customer names and balances.
      const { data: u } = await supabase.auth.getUser();
      if (u.user) {
        const { error: failed } = await supabase.from("push_devices").delete().eq("user_id", u.user.id);
        if (failed) throw failed;
      }
      if (scope === "global") { await qc.cancelQueries(); qc.clear(); }
      const { error: failed } = await supabase.auth.signOut({ scope });
      if (failed) throw failed;
      // This device keeps its own alerts when only the others were signed out.
      if (scope === "others" && "Notification" in window && Notification.permission === "granted") await enablePush(lang).catch(() => undefined);
      return scope;
    },
    onSuccess: (scope) => {
      if (scope === "global") return void navigate({ to: "/auth", replace: true });
      toast.success(t("othersSignedOut"));
      void qc.invalidateQueries({ queryKey: ["my_devices"] });
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <>
      <section className="rounded-2xl border bg-card p-4 shadow-soft">
        <h2 className="text-lg font-bold">{t("devicesTitle")}</h2>
        {error ? <p role="alert" className="mt-2 text-destructive">{explainError(error, t)}</p> : !data ? <p className="mt-2 text-muted-foreground">{t("loading")}</p> : (
          <ul className="mt-2 divide-y" data-testid="device-list">
            {data.map((s) => (
              <li key={s.id} className="flex items-start gap-3 py-3">
                <MonitorSmartphone className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{s.device || t("deviceUnknown")}</p>
                  <p className="text-sm text-muted-foreground">{t("deviceLastUsed")} {formatDateTime(s.last_used_at, lang)}</p>
                </div>
                {s.is_current ? <span className="shrink-0 rounded-full bg-primary/12 px-2.5 py-1 text-xs font-semibold text-primary">{t("deviceThis")}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border bg-card p-4 shadow-soft">
        <p className="text-sm text-muted-foreground">{t("signOutHint")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="w-full sm:w-auto" disabled={out.isPending || !data || data.length < 2} onClick={() => window.confirm(t("signOutOthersConfirm")) && out.mutate("others")}><LogOut /> {t("signOutOthers")}</Button>
          <Button variant="destructive" size="lg" className="w-full sm:w-auto" disabled={out.isPending} onClick={() => window.confirm(t("signOutAllConfirm")) && out.mutate("global")}><LogOut /> {t("signOutAll")}</Button>
        </div>
      </section>
    </>
  );
}
