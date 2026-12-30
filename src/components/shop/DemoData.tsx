import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import type { ShopRole } from "@/lib/roles";
import { demoStatusQuery, loadDemoData, removeDemoData } from "@/lib/shop-data";

function RemoveDemoButton() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: async () => {
      // Counted again right before asking, so the question names what will really go.
      const now = await qc.fetchQuery({ ...demoStatusQuery(), staleTime: 0 });
      const extra = now.own_records > 0 ? `\n\n${t("demoRemoveOwn").replace("{n}", String(now.own_records))}` : "";
      if (!window.confirm(t("demoRemoveConfirm") + extra)) return false;
      await removeDemoData();
      return true;
    },
    onSuccess: (removed) => {
      if (!removed) return;
      toast.success(t("demoRemoved"));
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <Button variant="outline" size="sm" className="shrink-0" disabled={remove.isPending} onClick={() => remove.mutate()}>
      <Trash2 /> {remove.isPending ? t("loading") : t("demoRemove")}
    </Button>
  );
}

/** Shown on every page while sample data is in the shop, so samples are never mistaken for real figures. */
export function DemoBanner({ role }: { role: ShopRole }) {
  const { t } = useI18n();
  const { data } = useQuery(demoStatusQuery());
  if (!data?.loaded) return null;
  return (
    <section aria-label={t("demoData")} className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-credit bg-credit/15 px-4 py-3 print:hidden">
      <p className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-sm font-semibold">
        <FlaskConical className="size-5 shrink-0" aria-hidden /> {t("demoBanner")}
      </p>
      {role === "owner" ? <RemoveDemoButton /> : null}
    </section>
  );
}

/** Adds or removes the sample data; hidden once a shop has its own sales, customers or expenses. */
export function DemoDataCard({ onLoaded }: { onLoaded?: () => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery(demoStatusQuery());
  const load = useMutation({
    mutationFn: () => loadDemoData(lang),
    onSuccess: async () => {
      await qc.invalidateQueries();
      toast.success(t("demoAdded"));
      onLoaded?.();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (!data || (!data.loaded && !data.can_load)) return null;
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-soft">
      <p className="flex items-center gap-2 font-semibold"><FlaskConical className="size-5 text-primary" aria-hidden /> {t("demoData")}</p>
      <p className="mb-3 mt-1 text-sm text-muted-foreground">{t(data.loaded ? "demoLoadedHint" : "demoHint")}</p>
      {data.loaded ? <RemoveDemoButton /> : (
        <Button variant="outline" disabled={load.isPending} onClick={() => load.mutate()}>
          {load.isPending ? t("loading") : t("demoAdd")}
        </Button>
      )}
    </section>
  );
}
