import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { History } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { useI18n } from "@/lib/i18n";
import { SETTINGS_INFO, type SettingsPage } from "@/lib/settings-pages";
import { auditLogQuery } from "@/lib/shop-data";
import { PageHeader } from "./AppShell";
import { AuditEntry } from "./AuditEntry";
import { AutomaticBackupSection } from "./AutomaticBackupSection";
import { BackupSection } from "./BackupSection";
import { ExportSection } from "./ExportSection";
import { RemindAllOverdue } from "./RemindDialogs";
import { CustomersTableSection } from "./CustomersTableSection";
import { DemoDataCard } from "./DemoData";
import { MessageTemplatesSection } from "./MessageTemplatesSection";
import { ModulesSection } from "./ModulesSection";
import { NotificationsSection } from "./NotificationsSection";
import { PaymentSettings } from "./PaymentSettings";
import { PlanSection } from "./PlanSection";
import { RegionSection } from "./RegionSection";
import { SecuritySection } from "./SecuritySection";
import { SetupCard } from "./SetupCard";
import { ShopProfileSection } from "./ShopProfileSection";
import { StaffSection } from "./StaffSection";

const CONTENT: Record<SettingsPage, () => ReactNode> = {
  shop: () => <ShopProfileSection />,
  payment: () => <PaymentSettings />,
  customers: () => <CustomersTableSection />,
  messages: () => <><RemindAllOverdue className="w-full" /><MessageTemplatesSection /></>,
  staff: () => <><StaffSection /><LatestChanges /></>,
  plan: () => <PlanSection />,
  setup: () => <><SetupCard /><DemoDataCard /></>,
  backup: () => <><ExportSection /><BackupSection /><AutomaticBackupSection /></>,
  modules: () => <ModulesSection />,
  notifications: () => <NotificationsSection />,
  region: () => <RegionSection />,
  security: () => <SecuritySection />,
};

/** One Settings page: its title and its own short form. */
export function SettingsPageBody({ page }: { page: SettingsPage }) {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t(SETTINGS_INFO[page].title)} subtitle={t(SETTINGS_INFO[page].hint)} />
      <div className="space-y-5">{CONTENT[page]()}</div>
    </>
  );
}

function LatestChanges() {
  const { t } = useI18n();
  const { data, error } = useQuery(auditLogQuery(1));
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t("auditLog")}</h2>
        <Button asChild variant="outline" size="sm"><Link to="/audit"><History /> {t("seeAll")}</Link></Button>
      </div>
      {error ? <p role="alert" className="text-destructive">{explainError(error, t)}</p> : !data ? <p className="text-muted-foreground">{t("loading")}</p> : data.rows.length === 0 ? <p className="text-muted-foreground">{t("auditEmpty")}</p> : (
        <ul className="space-y-3">{data.rows.slice(0, 5).map((h) => <AuditEntry key={h.id} h={h} />)}</ul>
      )}
    </section>
  );
}
