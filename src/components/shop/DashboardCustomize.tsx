import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useI18n, type DictKey } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";

/** Dashboard sections the owner may hide. Recurring payments always stay visible. */
export const DASHBOARD_SECTIONS = ["creditDeadlines", "creditAging", "cashFlow", "debt", "stock", "charts", "daySales"] as const;
export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number];
const sectionLabel: Record<DashboardSection, DictKey> = {
  creditDeadlines: "creditDeadlines", creditAging: "creditAging", cashFlow: "cashFlowSummary", debt: "outstandingDebt", stock: "stockValue", charts: "last7Days", daySales: "daySales",
};
const EDIT_URL = "https://lovable.dev/projects/85b1c234-7985-4cb5-bcf2-e6300c35ec10";

export function useHiddenSections() {
  const { data } = useQuery(shopProfileQuery());
  return new Set<string>(data?.profile?.dashboard_hidden ?? []);
}

/** Owner-only: choose which dashboard sections show, and open the app in Lovable to change it. */
export function DashboardCustomize() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const hidden = useHiddenSections();
  const save = useMutation({
    mutationFn: (next: string[]) => saveShopProfile({ dashboard_hidden: next }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["shop_profile"] }),
    onError: (e) => toast.error(e.message || t("somethingWrong")),
  });
  function toggle(id: DashboardSection, show: boolean) {
    const next = new Set(hidden);
    if (show) next.delete(id); else next.add(id);
    save.mutate(DASHBOARD_SECTIONS.filter((s) => next.has(s)));
  }
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><SlidersHorizontal /> {t("customizeDashboard")}</Button>
      <Button asChild variant="outline" size="sm"><a href={EDIT_URL} target="_blank" rel="noreferrer"><ExternalLink /> {t("editWithLovable")}</a></Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("customizeDashboard")}</DialogTitle>
            <DialogDescription>{t("customizeHint")}</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {DASHBOARD_SECTIONS.map((s) => (
              <li key={s} className="flex items-center justify-between gap-3">
                <Label htmlFor={`dash-${s}`}>{t(sectionLabel[s])}</Label>
                <Switch id={`dash-${s}`} checked={!hidden.has(s)} disabled={save.isPending} onCheckedChange={(v) => toggle(s, v)} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{t("editWithLovableHint")}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
