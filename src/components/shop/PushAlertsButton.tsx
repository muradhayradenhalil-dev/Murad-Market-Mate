import { useState } from "react";
import { BellPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { enablePush } from "@/lib/push";

/** Turns on daily phone/browser alerts for fixed expenses and Equb due soon or overdue. */
export function PushAlertsButton() {
  const { t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    setBusy(true);
    try {
      const s = await enablePush(lang);
      if (s === "registered") toast.success(t("pushOn"));
      else if (s === "open-in-new-tab") toast.error(t("pushNewTab"));
      else if (s === "denied") toast.error(t("pushDenied"));
      else toast.error(t("pushUnsupported"));
    } catch {
      toast.error(t("somethingWrong"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={onClick} className="mb-4">
      <BellPlus /> {t("pushEnable")}
    </Button>
  );
}
