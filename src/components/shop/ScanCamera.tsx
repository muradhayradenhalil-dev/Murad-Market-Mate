import { useEffect, useRef, useState } from "react";
import { mediaProblem, type MediaProblem } from "@/lib/device-permissions";
import { useI18n } from "@/lib/i18n";
import { PermissionHelp } from "./PermissionHelp";

/**
 * Live camera barcode reader shown inside the page. In continuous mode it keeps reading and
 * ignores the same code for two seconds, so one item held in view is not counted many times.
 */
export function ScanCamera({ continuous, onCode, onDone }: { continuous: boolean; onCode: (code: string) => void; onDone: () => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ continuous, onCode, onDone });
  latest.current = { continuous, onCode, onDone };

  useEffect(() => {
    setProblem(null);
    let stop: (() => void) | undefined;
    let ended = false;
    let last = { code: "", at: 0 };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("unsupported"), { name: "Unsupported" });
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (ended || !video.current) return;
        const controls = await new BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: "environment" } }, video.current, (res) => {
          if (!res || ended) return;
          const code = res.getText();
          const now = Date.now();
          if (code === last.code && now - last.at < 2000) return;
          last = { code, at: now };
          navigator.vibrate?.(60);
          latest.current.onCode(code);
          if (!latest.current.continuous) { ended = true; controls.stop(); latest.current.onDone(); }
        });
        stop = () => controls.stop();
        if (ended) controls.stop();
      } catch (e) {
        if (!ended) setProblem(mediaProblem(e, Boolean(navigator.mediaDevices?.getUserMedia)));
      }
    })();
    return () => { ended = true; stop?.(); };
  }, [attempt]);

  if (problem) return <PermissionHelp device="camera" problem={problem} onRetry={() => setAttempt((n) => n + 1)} />;
  return <div className="space-y-2">
    <video ref={video} className="aspect-video w-full rounded-xl bg-black object-cover" muted playsInline aria-label={t("scanHint")} />
    <p className="text-sm text-muted-foreground">{continuous ? t("scanContinuousHint") : t("scanHint")}</p>
  </div>;
}
