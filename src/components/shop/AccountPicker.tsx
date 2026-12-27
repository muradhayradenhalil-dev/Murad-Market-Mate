import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { canUseMoney } from "@/lib/roles";
import { moneyAccountsQuery } from "@/lib/shop-data";

/** Optional wallet account; linking records the money movement in that account automatically. */
export function AccountPicker({ value, onChange, id, kind, label }: { value: string; onChange: (v: string) => void; id: string; kind?: string; label?: string }) {
  const { t } = useI18n();
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  // Accounts are money data: roles without it (employees, stock keepers) are not shown a picker they cannot fill.
  const allowed = canUseMoney(role);
  const { data: all = [] } = useQuery({ ...moneyAccountsQuery(), enabled: allowed });
  if (!allowed) return null;
  const accounts = kind ? all.filter((a) => a.kind === kind) : all;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label ?? t("walletAccount")}</Label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">{t("noWalletLink")}</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
      </select>
    </div>
  );
}
