import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { closingDue, shopHour } from "@/lib/day-closing";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { dayClosedQuery, shopProfileQuery } from "@/lib/shop-data";

/** Shown on every page from the owner's chosen hour until today is closed. */
export function ClosingReminder() {
  const { t } = useI18n();
  const { data: shop } = useQuery(shopProfileQuery());
  const hour = shop?.profile?.closing_reminder_hour;
  const { data: closed } = useQuery({ ...dayClosedQuery(todayISO()), enabled: hour != null, refetchInterval: 10 * 60_000 });
  if (closed == null || !closingDue(hour, shopHour(), closed)) return null;
  return (
    <section role="status" className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-credit bg-credit/15 p-3 print:hidden">
      <p className="font-semibold">{t("closingNotYet")}</p>
      <Button asChild size="sm"><Link to="/closing"><LockKeyhole /> {t("closeDay")}</Link></Button>
    </section>
  );
}
