import { Button } from "@/components/ui/button";
import type { MediaProblem } from "@/lib/device-permissions";
import { useI18n, type DictKey } from "@/lib/i18n";

/** Plain guidance when the camera or microphone cannot start, with a way to try again. */
export function PermissionHelp({ device, problem, onRetry }: { device: "camera" | "microphone"; problem: MediaProblem; onRetry?: () => void }) {
  const { t } = useI18n();
  const cam = device === "camera";
  const title: DictKey = problem === "denied" ? (cam ? "permCameraDenied" : "permMicDenied") : problem === "missing" ? (cam ? "permCameraMissing" : "permMicMissing") : problem === "busy" ? "permBusy" : problem === "unsupported" ? "permUnsupported" : cam ? "cameraError" : "permMicOther";
  return <div role="alert" className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
    <p className="font-semibold text-destructive">{t(title)}</p>
    {problem === "denied" && <ol className="list-decimal space-y-1 pl-5 text-muted-foreground"><li>{t("permStep1")}</li><li>{t(cam ? "permStep2Camera" : "permStep2Mic")}</li><li>{t("permStep3")}</li></ol>}
    {cam && <p className="text-muted-foreground">{t("permCameraFallback")}</p>}
    {onRetry && <Button type="button" size="sm" variant="outline" onClick={onRetry}>{t("permRetry")}</Button>}
  </div>;
}
