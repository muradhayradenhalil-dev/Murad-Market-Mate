import { accountBrand, accountName } from "@/lib/account-brand";
import type { PaymentMethod } from "@/lib/finance";
import { useI18n, type DictKey } from "@/lib/i18n";
import type { MoneyAccountRow } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { methodBg, methodIcon } from "./MethodBadge";

type Account = Pick<MoneyAccountRow, "kind" | "nickname" | "number">;

/** Name to show for an account in the current language. */
export function useAccountName() {
  const { t, lang } = useI18n();
  return (a: Pick<Account, "kind" | "nickname"> | undefined) => (a ? accountName(a, lang) || t(`kind_${a.kind}` as DictKey) : "—");
}

export function AccountMark({ account, className }: { account: Account; className?: string }) {
  const brand = accountBrand(account);
  const kind = (account.kind in methodIcon ? account.kind : "bank") as PaymentMethod | "card";
  const Icon = methodIcon[kind];
  return (
    <span aria-hidden data-brand={brand?.id ?? account.kind} className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold tracking-tight text-on-method", methodBg[kind], className)}>
      {brand && brand.id !== "telebirr" ? brand.mark : <Icon className="size-6" />}
    </span>
  );
}

/** Icon, nickname, and the number small underneath. */
export function AccountTitle({ account }: { account: Account }) {
  const name = useAccountName();
  return (
    <span className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      <AccountMark account={account} />
      <span className="min-w-0">
        <span className="block break-words font-bold leading-snug">{name(account)}</span>
        <span className="num block break-all text-sm text-muted-foreground">{account.number}</span>
      </span>
    </span>
  );
}
