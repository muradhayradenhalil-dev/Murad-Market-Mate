import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { explainError } from "@/lib/errors";
import { useI18n, type DictKey } from "@/lib/i18n";
import { ASSIGNABLE_ROLES, permissionLocked, rolePermissions, type RolePermissions, type StaffRole } from "@/lib/roles";

const LIST: [keyof RolePermissions, DictKey][] = [
  ["see_profit", "seeProfit"], ["edit_stock", "editStockPrices"], ["delete_records", "deleteRecords"],
  ["see_credit", "seeCredit"], ["record_credit", "recordCredit"], ["export_data", "exportData"],
];

/** `extra` keeps switches available for people who still have an older role. */
export function RolePermissionSettings({ extra }: { extra: StaffRole[] }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const rows = useQuery({ queryKey: ["shop_role_permissions"], queryFn: async () => { const { data, error } = await supabase.from("shop_role_permissions").select("*"); if (error) throw error; return data; } });
  const [draft, setDraft] = useState<Partial<Record<StaffRole, RolePermissions>>>({});
  const save = useMutation({
    mutationFn: async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Not signed in");
      const owner_id = data.user.id;
      const { error } = await supabase.from("shop_role_permissions").upsert(Object.entries(draft).map(([role, v]) => ({ ...v!, role, owner_id })));
      if (error) throw error;
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["shop_role_permissions"] }); setDraft({}); toast.success(t("saved")); },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (!rows.data) return <p className="text-muted-foreground">{rows.error ? explainError(rows.error, t) : t("loading")}</p>;
  const changed = Object.keys(draft).length > 0;
  return (
    <form className="space-y-4 rounded-2xl border bg-card p-4 shadow-soft" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <h2 className="text-lg font-bold">{t("rolePermissions")}</h2>
      <p className="rounded-xl bg-muted p-3 text-sm"><strong>{t("role_owner")}:</strong> {t("ownerAll")}</p>
      {[...ASSIGNABLE_ROLES, ...extra].map((role) => {
        const values = draft[role] ?? rolePermissions(role, rows.data.find((r) => r.role === role));
        return (
          <fieldset key={role} className="rounded-xl border px-3 pb-1">
            <legend className="px-1 font-bold">{t(`role_${role}`)}</legend>
            {LIST.map(([key, label]) => {
              const needsBalances = key === "record_credit" && !values.see_credit;
              const off = permissionLocked(role, key) || needsBalances;
              return (
                <label key={key} className={`flex min-h-12 items-center justify-between gap-3 border-b last:border-0 ${off ? "text-muted-foreground" : ""}`}>
                  <span>{t(label)}{needsBalances ? <span className="block text-xs">{t("needsSeeCredit")}</span> : null}</span>
                  <Switch aria-label={`${t(`role_${role}`)}: ${t(label)}`} checked={values[key] && !off} disabled={off || save.isPending} onCheckedChange={(on) => setDraft({ ...draft, [role]: { ...values, [key]: on } })} />
                </label>
              );
            })}
          </fieldset>
        );
      })}
      <p className="text-sm text-muted-foreground">{t("lockedHint")}</p>
      <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={!changed || save.isPending}><Save /> {save.isPending ? t("loading") : t("save")}</Button>
    </form>
  );
}
