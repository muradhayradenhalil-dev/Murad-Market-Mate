import { explainError } from "@/lib/errors";
import { SettingsAutomation } from "@/components/shop/SettingsAutomation";
import { saveShopProfile } from "@/lib/shop-data";
import { BusinessTypeSection } from "@/components/shop/BusinessTypeSection";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, History, ImageUp, RefreshCw, Save, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buildBackupZip, restorePhotosFromBackup } from "@/lib/shop-backup";
import { toast } from "sonner";
import { PageHeader } from "@/components/shop/AppShell";
import { MessageTemplatesSection } from "@/components/shop/MessageTemplatesSection";
import { DemoDataCard } from "@/components/shop/DemoData";
import { SetupCard } from "@/components/shop/SetupCard";
import { StoreProfileSection } from "@/components/shop/StoreProfileSection";
import { StaffSection } from "@/components/shop/StaffSection";
import { LanguageToggle } from "@/components/shop/LanguageToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import {
  customersQuery,
  deleteRow,
  updateCustomer,
  type Customer,
} from "@/lib/shop-data";
import { todayISO } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Murad Market Mate" },
      { name: "description", content: "Manage shop data, customers, language and backups." },
      { property: "og:title", content: "Settings — Murad Market Mate" },
      { property: "og:description", content: "Manage shop data, customers, language and backups." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: customers = [], isLoading } = useQuery(customersQuery());

  const backup = useMutation({
    mutationFn: buildBackupZip,
    onSuccess: ({ blob, photos, missing }) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `murad-shop-backup-${todayISO()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      if (missing === 0) void saveShopProfile({ last_backup_at: new Date().toISOString() }).then(() => qc.invalidateQueries({queryKey:["shop_profile"]}));
      toast.success(t("backupDone").replace("{n}", String(photos)));
      if (missing > 0) toast.warning(t("backupPhotosMissing").replace("{n}", String(missing)));
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const restoreInput = useRef<HTMLInputElement>(null);
  const restore = useMutation({
    mutationFn: restorePhotosFromBackup,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["debt_payments"] });
      if (r.found === 0) toast.info(t("restoreNone"));
      else toast.success(t("restoreDone").replace("{n}", String(r.restored)).replace("{m}", String(r.alreadyThere)));
      if (r.noPayment + r.keptCurrent > 0) toast.info(t("restoreSkipped").replace("{n}", String(r.noPayment + r.keptCurrent)));
      if (r.failed > 0) toast.error(t("restoreFailed").replace("{n}", String(r.failed)));
    },
    onError: (e) => toast.error(t(e instanceof Error && e.message === "not_a_backup" ? "notABackup" : "somethingWrong")),
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t("settings")} subtitle={t("settingsSub")} />

      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border bg-card p-4 shadow-soft">
          <p className="mb-2 font-semibold">{t("language")}</p>
          <LanguageToggle />
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-soft">
          <p className="font-semibold">{t("auditLog")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("auditLogHint")}</p>
          <Button asChild variant="outline" className="mt-3">
            <Link to="/audit"><History /> {t("openAuditLog")}</Link>
          </Button>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-soft">
          <p className="font-semibold">{t("backup")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("backupHint")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="hero" onClick={() => backup.mutate()} disabled={backup.isPending}>
              <Download /> {backup.isPending ? t("loading") : t("downloadBackup")}
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await qc.invalidateQueries();
                toast.success(t("refreshed"));
              }}
            >
              <RefreshCw /> {t("refreshData")}
            </Button>
          </div>
          <div className="mt-4 border-t pt-3">
            <input
              ref={restoreInput}
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              tabIndex={-1}
              aria-label={t("restorePhotos")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) restore.mutate(file);
              }}
            />
            <Button variant="outline" disabled={restore.isPending} onClick={() => restoreInput.current?.click()}>
              <ImageUp /> {restore.isPending ? t("loading") : t("restorePhotos")}
            </Button>
            <p className="mt-1 text-xs text-muted-foreground">{t("restorePhotosHint")}</p>
          </div>
        </div>
      </section>

      <SetupCard />
      <DemoDataCard />
      <SettingsAutomation />
      <StoreProfileSection />

      <MessageTemplatesSection />

      <BusinessTypeSection />

      <StaffSection />

      <section>
        <h2 className="mb-3 text-lg font-bold">
          {t("shopData")} · {t("customersTable")}
        </h2>
        <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
          {customers.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {isLoading ? t("loading") : t("noCustomers")}
            </p>
          ) : (
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3">{t("name")}</th>
                  <th className="p-3">{t("phone")}</th>
                  <th className="p-3">{t("limitLabel")}</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.map((c) => (
                  <CustomerEditRow key={c.id} c={c} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

function CustomerEditRow({ c }: { c: Customer }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState(c.name);
  const [phone, setPhone] = useState(c.phone ?? "");
  const [limit, setLimit] = useState(c.credit_limit ? String(c.credit_limit) : "");
  useEffect(() => {
    setName(c.name);
    setPhone(c.phone ?? "");
    setLimit(c.credit_limit ? String(c.credit_limit) : "");
  }, [c]);
  const dirty =
    name !== c.name ||
    phone !== (c.phone ?? "") ||
    limit !== (c.credit_limit ? String(c.credit_limit) : "");

  const save = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      return updateCustomer(c.id, {
        name: name.trim(),
        phone: phone.trim() || null,
        credit_limit: Number(limit) > 0 ? Number(limit) : null,
      });
    },
    onSuccess: () => {
      toast.success(t("customerSaved"));
      qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  const del = useMutation({
    mutationFn: () => deleteRow("customers", c.id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: () => toast.error(t("cannotDeleteCustomer")),
  });

  return (
    <tr>
      <td className="p-2">
        <Input aria-label={t("name")} value={name} onChange={(e) => setName(e.target.value)} />
      </td>
      <td className="p-2">
        <Input
          aria-label={t("phone")}
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </td>
      <td className="p-2">
        <Input
          aria-label={t("limitLabel")}
          type="number"
          min="0"
          step="any"
          className="num"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
        />
      </td>
      <td className="whitespace-nowrap p-2 text-right">
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("save")}
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate()}
        >
          <Save />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("delete")}
          onClick={() => window.confirm(t("confirmDelete")) && del.mutate()}
        >
          <Trash2 />
        </Button>
      </td>
    </tr>
  );
}
