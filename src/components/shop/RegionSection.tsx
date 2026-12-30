import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { CURRENCIES, DATE_FORMATS, formatDate, setRegion, todayISO } from "@/lib/format";
import { useI18n, type Lang } from "@/lib/i18n";
import { saveShopProfile, shopProfileQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

type Draft = { lang: Lang; currency: string; date_format: string };

export function RegionSection() {
  const { t, lang, setLang } = useI18n();
  const qc = useQueryClient();
  const router = useRouter();
  const { data, error } = useQuery(shopProfileQuery());
  const [draft, setDraft] = useState<Partial<Draft>>({});
  const save = useMutation({
    mutationFn: async (v: Draft) => {
      await saveShopProfile({ currency: v.currency, date_format: v.date_format });
      return v;
    },
    onSuccess: async (v) => {
      setRegion(v);
      setLang(v.lang);
      await qc.invalidateQueries({ queryKey: ["shop_profile"] });
      await router.invalidate();
      setDraft({});
      toast.success(t("saved"));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  if (error) return <p role="alert" className="text-destructive">{explainError(error, t)}</p>;
  if (!data) return <p className="text-muted-foreground">{t("loading")}</p>;
  const v: Draft = { lang, currency: data.profile?.currency ?? "ETB", date_format: data.profile?.date_format ?? "text", ...draft };
  const choices = [
    { key: "lang" as const, title: t("language"), hint: t("languageDeviceHint"), options: [{ value: "am", label: "አማርኛ" }, { value: "en", label: "English" }] },
    { key: "currency" as const, title: t("currency"), hint: t("currencyHint"), options: CURRENCIES.map((c) => ({ value: c, label: t(`cur_${c}`) })) },
    { key: "date_format" as const, title: t("dateFormat"), hint: t("dateFormatHint"), options: DATE_FORMATS.map((f) => ({ value: f, label: `${t(`date_${f}`)} · ${formatDate(todayISO(), v.lang, undefined, f)}` })) },
  ];
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(v); }}>
      {choices.map((c) => (
        <fieldset key={c.key} className="rounded-2xl border bg-card p-4 shadow-soft">
          <legend className="sr-only">{c.title}</legend>
          <h2 aria-hidden className="text-lg font-bold">{c.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{c.hint}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {c.options.map((o) => (
              <label key={o.value} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 font-semibold", v[c.key] === o.value && "border-primary bg-primary/12")}>
                <input type="radio" name={c.key} className="size-5 shrink-0 accent-primary" value={o.value} checked={v[c.key] === o.value} onChange={() => setDraft({ ...draft, [c.key]: o.value })} />
                <span className="min-w-0">{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <Button type="submit" variant="hero" size="lg" className="w-full sm:w-auto" disabled={save.isPending}><Save /> {save.isPending ? t("loading") : t("save")}</Button>
    </form>
  );
}
