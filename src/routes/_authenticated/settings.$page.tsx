import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { SettingsPageBody } from "@/components/shop/SettingsPageBody";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { SETTINGS_PAGES } from "@/lib/settings-pages";

const known = (page: string) => SETTINGS_PAGES.find((p) => p === page);

export const Route = createFileRoute("/_authenticated/settings/$page")({
  beforeLoad: ({ params }) => {
    if (!known(params.page)) throw redirect({ to: "/settings", replace: true });
  },
  head: () => ({ meta: [{ title: "Settings — Murad Market Mate" }, { name: "description", content: "One page of the shop's settings." }] }),
  component: SettingsSection,
});

function SettingsSection() {
  const { t } = useI18n();
  const page = known(Route.useParams().page) ?? "shop";
  return (
    <>
      <Button asChild variant="ghost" className="-ml-3 mb-2 md:hidden"><Link to="/settings"><ArrowLeft /> {t("backToSettings")}</Link></Button>
      <SettingsPageBody key={page} page={page} />
    </>
  );
}
