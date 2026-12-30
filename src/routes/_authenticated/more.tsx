import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/shop/AppShell";
import { useModules } from "@/hooks/use-modules";
import { useI18n } from "@/lib/i18n";
import { moreItemsFor } from "@/lib/nav";

export const Route = createFileRoute("/_authenticated/more")({
  head: () => ({
    meta: [
      { title: "More — Murad Market Mate" },
      { name: "description", content: "Expenses, money, suppliers, Equb, loans, reports, AI advisor and settings." },
      { property: "og:title", content: "More — Murad Market Mate" },
      { property: "og:description", content: "Expenses, money, suppliers, Equb, loans, reports, AI advisor and settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MorePage,
});

function MorePage() {
  const { t } = useI18n();
  const { role, permissions } = Route.useRouteContext();
  const items = moreItemsFor(role, permissions, useModules());
  return (
    <div>
      <PageHeader title={t("more")} subtitle={t("moreSubtitle")} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((n) => (
          <li key={n.to}>
            <Link to={n.to} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border bg-card p-4 text-lg font-semibold shadow-soft active:bg-muted">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/12 text-primary">
                <n.icon className="size-6" aria-hidden />
              </span>
              <span className="truncate">{t(n.key)}</span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
