import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, useLocation } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useI18n, type DictKey } from "@/lib/i18n";
import { backupIsOld, SETTINGS_GROUPS, SETTINGS_INFO, type SettingsPage } from "@/lib/settings-pages";
import { shopProfileQuery } from "@/lib/shop-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/settings")({ component: SettingsLayout });

/** Phone: the list, or one page. Tablet and desktop: the list stays on the left and the page opens on the right. */
function SettingsLayout() {
  const { t } = useI18n();
  const { data } = useQuery(shopProfileQuery());
  const path = useLocation({ select: (l) => l.pathname.replace(/\/$/, "") });
  const atList = path === "/settings";
  const current = atList ? "shop" : path.split("/")[2];
  const p = data?.profile;
  // Reminders stay visible on the list, so nothing important hides inside a page.
  const notes: Partial<Record<SettingsPage, DictKey>> = data
    ? {
        ...(!p?.tin?.trim() || !p.receipt_footer?.trim() ? { shop: "receiptDetailsReminder" as const } : {}),
        ...(backupIsOld(p?.last_backup_at) ? { backup: "backupOverdue" as const } : {}),
      }
    : {};
  return (
    <div className="gap-8 md:grid md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]">
      <nav aria-label={t("settings")} className={cn("space-y-5 md:block md:self-start", !atList && "hidden")}>
        <p className="text-2xl font-bold" role={atList ? "heading" : undefined} aria-level={atList ? 1 : undefined}>{t("settings")}</p>
        {SETTINGS_GROUPS.map((g) => (
          <div key={g.title}>
            <p className="mb-2 px-1 font-semibold text-muted-foreground">{t(g.title)}</p>
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">
              {g.pages.map((page) => {
                const { title, hint, icon: Icon } = SETTINGS_INFO[page];
                const note = notes[page];
                const on = current === page;
                return (
                  <li key={page}>
                    <Link to="/settings/$page" params={{ page }} aria-current={on && !atList ? "page" : undefined} className={cn("grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4 hover:bg-muted active:bg-muted md:min-h-12 md:py-3", on && "md:bg-primary/12 md:text-primary")}>
                      <span className="flex size-11 items-center justify-center rounded-xl bg-primary/12 text-primary md:size-9"><Icon className="size-6 md:size-5" aria-hidden /></span>
                      <span className="min-w-0">
                        <span className="block text-lg font-semibold md:text-base">{t(title)}</span>
                        <span className="block text-sm text-muted-foreground md:hidden">{t(hint)}</span>
                        {note ? <span className="mt-1 block rounded-lg bg-credit/20 px-2 py-1 text-sm text-foreground">{t(note)}</span> : null}
                      </span>
                      <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="min-w-0 max-w-3xl"><Outlet /></div>
    </div>
  );
}
