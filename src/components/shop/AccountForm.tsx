import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { BANKS } from "@/lib/account-brand";
import { explainError } from "@/lib/errors";
import { useI18n, type DictKey } from "@/lib/i18n";
import { ACCOUNT_KINDS, type AccountKind } from "@/lib/shop-data";
import { cn } from "@/lib/utils";
import { methodBg } from "./MethodBadge";

/** Adds a bank, Telebirr, cash or card account; used by the Money page and the guided setup. */
export function AccountForm({ onSaved, onCancel, onDirty }: { onSaved?: () => void; onCancel?: () => void; onDirty?: (dirty: boolean) => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("bank");
  const [nickname, setNickname] = useState("");
  const [opening, setOpening] = useState("");
  const numbered = kind === "bank" || kind === "telebirr";
  const dirty = name.trim() !== "" || nickname.trim() !== "" || opening !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("money_accounts").insert({ name: name.trim(), nickname: nickname.trim() || null, kind, opening_balance: Number(opening) || 0 });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("accountSaved"));
      setName("");
      setNickname("");
      setOpening("");
      qc.invalidateQueries();
      onSaved?.();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
      <div className="space-y-2">
        <Label>{t("accountKind")}</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ACCOUNT_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={cn("rounded-lg border px-2 py-2.5 text-sm font-semibold", kind === k ? cn(methodBg[k], "border-transparent text-on-method") : "bg-card hover:bg-muted")}
            >
              {t(`kind_${k}` as DictKey)}
            </button>
          ))}
        </div>
      </div>
      {kind === "bank" ? (
        <div role="group" aria-label={t("chooseBank")} className="flex flex-wrap gap-2">
          {BANKS.map((b) => <Button key={b.id} type="button" size="sm" variant={nickname === b[lang] ? "default" : "outline"} aria-pressed={nickname === b[lang]} onClick={() => setNickname(b[lang])}>{b[lang]}</Button>)}
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="a-nick">{t("nickname")}</Label>
        <Input id="a-nick" value={nickname} maxLength={60} onChange={(e) => setNickname(e.target.value)} placeholder={t(kind === "telebirr" ? "nicknameTelebirr" : "nicknameBank")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="a-name">{t(numbered ? "accountNumber" : "accountName")}</Label>
        <Input id="a-name" maxLength={60} inputMode={numbered ? "numeric" : "text"} value={name} onChange={(e) => setName(e.target.value)} placeholder={t(kind === "telebirr" ? "accountPhoneHint" : numbered ? "accountNumberHint" : "accountNameHint")} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="a-open">{t("openingBalance")}</Label>
        <Input id="a-open" type="number" inputMode="decimal" step="any" value={opening} onChange={(e) => setOpening(e.target.value)} className="num" />
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? <Button type="button" variant="outline" onClick={onCancel}>{t("cancel")}</Button> : null}
        <Button type="submit" variant={onCancel ? "hero" : "outline"} disabled={save.isPending}>{save.isPending ? t("loading") : t(onCancel ? "save" : "addAccount")}</Button>
      </div>
    </form>
  );
}
