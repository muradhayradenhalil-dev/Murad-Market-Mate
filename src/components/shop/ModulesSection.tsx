import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { MODULE_ICON, MODULES, moduleChoices, moduleDefaults, moduleState, type ModuleState } from "@/lib/modules";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";

export function ModulesSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const router = useRouter();
  const { data, error } = useQuery(shopProfileQuery());
  const [draft, setDraft] = useState<ModuleState | null>(null);
  const type = data?.profile?.business_type;
  const save = useMutation({
    mutationFn: (s: ModuleState) => saveShopProfile({ modules: moduleChoices(s, type) }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["shop_profile"] });
      await router.invalidate();
      setDraft(null);
      toast.success(t("saved"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (error) return <p role="alert" className="text-destructive">{explainError(error, t)}</p>;
  if (!data) return <p className="text-muted-foreground">{t("loading")}</p>;
  const state = draft ?? moduleState(data.profile);
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(state); }}>
      <section className="rounded-2xl border bg-card p-4 shadow-soft">
        <p className="text-sm text-muted-foreground">{t("modulesHint")}</p>
        <ul className="mt-2 divide-y">
          {MODULES.map((m) => {
            const Icon = MODULE_ICON[m];
            return (
              <li key={m}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold">
                  <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">{t(`mod_${m}`)}</span>
                  <Switch aria-label={t(`mod_${m}`)} checked={state[m]} onCheckedChange={(on) => setDraft({ ...state, [m]: on })} />
                </label>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={save.isPending}><Save /> {save.isPending ? t("loading") : t("save")}</Button>
        <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto" onClick={() => setDraft(moduleDefaults(type))}>{t("modulesReset")}</Button>
      </div>
    </form>
  );
}
