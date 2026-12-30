import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/shop/AppShell";
import { useI18n, type DictKey } from "@/lib/i18n";
import { backupIsOld, SETTINGS_GROUPS, SETTINGS_INFO, type SettingsPage } from "@/lib/settings-pages";
import { shopProfileQuery } from "@/lib/shop-data";

export const Route = createFileRoute("/_authenticated/settings/")({
  head: () => ({
    meta: [
      { title: "Settings — Murad Market Mate" },
      { name: "description", content: "Shop details, payment accounts, staff, customers, backups and language." },
      { property: "og:title", content: "Settings — Murad Market Mate" },
      { property: "og:description", content: "Shop details, payment accounts, staff, customers, backups and language." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsList,
});

function SettingsList() {
  const { t } = useI18n();
  const { data } = useQuery(shopProfileQuery());
  const p = data?.profile;
  // Reminders stay visible here, so nothing important hides inside a page.
  const notes: Partial<Record<SettingsPage, DictKey>> = data
    ? {
        ...(!p?.tin?.trim() || !p.receipt_footer?.trim() ? { shop: "receiptDetailsReminder" as const } : {}),
        ...(backupIsOld(p?.last_backup_at) ? { backup: "backupOverdue" as const } : {}),
      }
    : {};
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("settings")} subtitle={t("settingsSub")} />
      <div className="space-y-6">
        {SETTINGS_GROUPS.map((g) => (
          <section key={g.title}>
            <h2 className="mb-2 px-1 text-base font-semibold text-muted-foreground">{t(g.title)}</h2>
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">
              {g.pages.map((page) => {
                const { title, hint, icon: Icon } = SETTINGS_INFO[page];
                const note = notes[page];
                return (
                  <li key={page}>
                    <Link to="/settings/$page" params={{ page }} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4 hover:bg-muted active:bg-muted">
                      <span className="flex size-11 items-center justify-center rounded-xl bg-primary/12 text-primary"><Icon className="size-6" aria-hidden /></span>
                      <span className="min-w-0">
                        <span className="block text-lg font-semibold">{t(title)}</span>
                        <span className="block text-sm text-muted-foreground">{t(hint)}</span>
                        {note ? <span className="mt-1 block rounded-lg bg-credit/20 px-2 py-1 text-sm">{t(note)}</span> : null}
                      </span>
                      <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
