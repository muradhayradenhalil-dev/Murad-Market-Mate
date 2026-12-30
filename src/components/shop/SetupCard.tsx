import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { useI18n, type DictKey } from "@/lib/i18n";
import { SETUP_STEPS } from "@/lib/shop-setup";
import { setupProgressQuery } from "@/lib/shop-data";

/** The five setup steps with what is done and what is left; each opens its own screen. */
export function SetupCard() {
  const { t } = useI18n();
  const { data } = useQuery(setupProgressQuery());
  const done = data ? SETUP_STEPS.filter((s) => data[s]).length : 0;
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-soft">
      <p className="font-semibold">{t("setupTitle")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{data ? t("setupCount").replace("{n}", String(done)).replace("{m}", String(SETUP_STEPS.length)) : t("loading")}</p>
      <ul className="mt-3 divide-y rounded-xl border">
        {SETUP_STEPS.map((s) => (
          <li key={s}>
            <Link to="/setup" search={{ step: s }} className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-2 hover:bg-muted">
              {data?.[s] ? <CheckCircle2 className="size-5 text-primary" aria-hidden /> : <Circle className="size-5 text-muted-foreground" aria-hidden />}
              <span className="font-semibold">{t(`setup_${s}` as DictKey)}</span>
              <span className="text-sm text-muted-foreground">{data ? t(data[s] ? "setupDone" : "setupLeft") : ""}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
