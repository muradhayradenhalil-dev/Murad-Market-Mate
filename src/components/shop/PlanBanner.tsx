import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { myPlanQuery, planSettingsQuery, planState } from "@/lib/plan";
import type { ShopRole } from "@/lib/roles";

/** A reminder only: an unpaid shop keeps working. The app owner sees payments waiting for approval instead. */
export function PlanBanner({ role }: { role: ShopRole }) {
  const { t, lang } = useI18n();
  const { data: plan } = useQuery({ ...myPlanQuery(), enabled: role === "owner" });
  const { data: settings } = useQuery({ ...planSettingsQuery(), enabled: role === "owner" });
  if (role !== "owner" || !plan) return null;
  const s = planState(plan, todayISO());
  let text = "";
  if (plan.is_admin) text = plan.waiting > 0 ? t("planAdminBanner").replace("{n}", String(plan.waiting)) : "";
  else if (s.remind && s.ends) {
    text = t(!s.active ? "planEnded" : s.kind === "trial" ? "planTrialSoon" : "planSoon")
      .replace("{d}", formatDate(s.ends, lang))
      .replace("{n}", settings ? formatMoney(settings.monthly_price, lang) : "");
  }
  if (!text) return null;
  return (
    <section aria-label={t("set_plan")} data-testid="plan-banner" className="mb-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-credit bg-credit/15 px-4 py-3 print:hidden">
      <BadgeCheck className="size-5" aria-hidden />
      <p className="text-sm font-semibold">{text}</p>
      <Link to="/settings/$page" params={{ page: "plan" }} className="font-semibold text-primary underline">{t("planOpen")}</Link>
    </section>
  );
}
