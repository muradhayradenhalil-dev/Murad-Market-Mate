import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { moneyAccountsQuery } from "@/lib/shop-data";

/** Optional wallet account; linking records the money movement in that account automatically. */
export function AccountPicker({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const { t } = useI18n();
  const { data: accounts = [] } = useQuery(moneyAccountsQuery());
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("walletAccount")}</Label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">{t("noWalletLink")}</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
      </select>
    </div>
  );
}
