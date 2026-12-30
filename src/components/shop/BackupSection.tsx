import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, ImageUp, RefreshCw } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { explainError } from "@/lib/errors";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { buildBackupZip, restorePhotosFromBackup } from "@/lib/shop-backup";
import { saveShopProfile } from "@/lib/shop-data";

export function BackupSection() {
  const { t } = useI18n();
  const qc = useQueryClient();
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
  );
}
