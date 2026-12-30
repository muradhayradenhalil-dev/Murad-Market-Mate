import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { ArrowLeft, History } from "lucide-react";
import type { ReactNode } from "react";
import { AccountForm } from "@/components/shop/AccountForm";
import { PageHeader } from "@/components/shop/AppShell";
import { AutomaticBackupSection } from "@/components/shop/AutomaticBackupSection";
import { BackupSection } from "@/components/shop/BackupSection";
import { BusinessTypeSection } from "@/components/shop/BusinessTypeSection";
import { CustomersTableSection } from "@/components/shop/CustomersTableSection";
import { DefaultLimitSection } from "@/components/shop/DefaultLimitSection";
import { DemoDataCard } from "@/components/shop/DemoData";
import { LanguageToggle } from "@/components/shop/LanguageToggle";
import { MessageTemplatesSection } from "@/components/shop/MessageTemplatesSection";
import { PlanSection } from "@/components/shop/PlanSection";
import { SetupCard } from "@/components/shop/SetupCard";
import { StaffSection } from "@/components/shop/StaffSection";
import { StoreProfileSection } from "@/components/shop/StoreProfileSection";
import { Button } from "@/components/ui/button";
import { useI18n, type DictKey } from "@/lib/i18n";
import { SETTINGS_INFO, SETTINGS_PAGES, type SettingsPage } from "@/lib/settings-pages";
import { moneyAccountsQuery } from "@/lib/shop-data";

const known = (page: string) => SETTINGS_PAGES.find((p) => p === page);

export const Route = createFileRoute("/_authenticated/settings/$page")({
  beforeLoad: ({ params }) => {
    if (!known(params.page)) throw redirect({ to: "/settings", replace: true });
  },
  head: () => ({ meta: [{ title: "Settings — Murad Market Mate" }, { name: "description", content: "One page of the shop's settings." }] }),
  component: SettingsSection,
});

const card = "rounded-2xl border bg-card p-4 shadow-soft";

function SettingsSection() {
  const { t } = useI18n();
  const page = known(Route.useParams().page) ?? "shop";
  const content: Record<SettingsPage, () => ReactNode> = {
    shop: () => <><StoreProfileSection /><BusinessTypeSection /></>,
    payment: () => <PaymentAccounts />,
    setup: () => <><SetupCard /><DemoDataCard /></>,
    staff: () => <StaffSection />,
    customers: () => <><DefaultLimitSection /><MessageTemplatesSection /><CustomersTableSection /></>,
    backup: () => (
      <>
        <BackupSection />
        <AutomaticBackupSection />
        <section className={card}>
          <h2 className="font-semibold">{t("auditLog")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("auditLogHint")}</p>
          <Button asChild variant="outline" className="mt-3"><Link to="/audit"><History /> {t("openAuditLog")}</Link></Button>
        </section>
      </>
    ),
    plan: () => <PlanSection />,
    language: () => <section className={card}><LanguageToggle /></section>,
  };
  return (
    <div className="mx-auto max-w-3xl">
      <Button asChild variant="ghost" className="-ml-3 mb-2"><Link to="/settings"><ArrowLeft /> {t("backToSettings")}</Link></Button>
      <PageHeader title={t(SETTINGS_INFO[page].title)} subtitle={t(SETTINGS_INFO[page].hint)} />
      <div className="space-y-5">{content[page]()}</div>
    </div>
  );
}

function PaymentAccounts() {
  const { t } = useI18n();
  const { data = [], isPending } = useQuery(moneyAccountsQuery());
  return (
    <>
      <section className={card}>
        {data.length === 0 ? <p className="text-muted-foreground">{t(isPending ? "loading" : "noAccounts")}</p> : (
          <ul className="divide-y">
            {data.map((a) => (
              <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <span className="num break-words font-semibold">{a.name}</span>
                <span className="text-sm text-muted-foreground">{t(`kind_${a.kind}` as DictKey)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to="/accounts">{t("openMoney")}</Link></Button>
          <Button asChild variant="outline"><Link to="/payment-sms">{t("paymentSms")}</Link></Button>
        </div>
      </section>
      <section className={card}>
        <h2 className="mb-3 text-lg font-bold">{t("addAccount")}</h2>
        <AccountForm />
      </section>
    </>
  );
}
