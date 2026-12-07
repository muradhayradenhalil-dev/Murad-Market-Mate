import { useQuery } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { addDays, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Shows the latest nightly run that auto-records rent/tax and Equb contributions. */
export function AutomationStatus() {
  const { t } = useI18n();
  const { data: run, isLoading } = useQuery({
    queryKey: ["automation_runs", "latest"],
    queryFn: async () => {
      const { data, error } = await supabase.from("automation_runs").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (isLoading) return null;
  const ok = !!run && run.run_on >= addDays(todayISO(), -1);
  return (
    <section className="mt-4 rounded-xl border bg-card p-4 shadow-soft">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-bold"><Bot className="size-4 shrink-0" aria-hidden />{t("autoStatus")}</h2>
        {run ? (
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", ok ? "bg-profit/15 text-profit" : "bg-destructive/15 text-destructive")}>
            {ok ? t("autoActive") : t("autoStale")}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {run
          ? `${t("autoLastRun")}: ${run.run_on} · ${t("autoRecorded").replace("{e}", String(run.expenses_recorded)).replace("{q}", String(run.equb_recorded))}`
          : t("autoNever")}
      </p>
    </section>
  );
}
