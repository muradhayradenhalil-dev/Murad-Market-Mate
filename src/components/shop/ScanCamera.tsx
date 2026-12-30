import { Flashlight, FlashlightOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { mediaProblem, type MediaProblem } from "@/lib/device-permissions";
import { useI18n } from "@/lib/i18n";
import { scanGate } from "@/lib/scan-session";
import { PermissionHelp } from "./PermissionHelp";

let audio: AudioContext | null = null;
/** A short beep on every read; silent where the browser blocks sound, the vibration still fires. */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === "suspended") void audio.resume();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 1320;
    gain.gain.setValueAtTime(0.15, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.12);
  } catch { /* sound is optional */ }
}

/**
 * Live camera barcode reader shown inside the page. In continuous mode it keeps reading and
 * counts an item once for as long as it stays in view; take it away and show it again to add another.
 * Every read beeps and vibrates; the flashlight button shows only where the camera has one.
 */
export function ScanCamera({ continuous, onCode, onDone }: { continuous: boolean; onCode: (code: string) => void; onDone: () => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [torch, setTorch] = useState<"none" | "off" | "on">("none");
  const torchSwitch = useRef<((on: boolean) => Promise<void>) | null>(null);
  const latest = useRef({ continuous, onCode, onDone });
  latest.current = { continuous, onCode, onDone };

  useEffect(() => {
    setProblem(null);
    setTorch("none");
    torchSwitch.current = null;
    let stop: (() => void) | undefined;
    let ended = false;
    const isNew = scanGate();
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("unsupported"), { name: "Unsupported" });
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        if (ended || !video.current) return;
        // Only the formats found on goods, read more thoroughly: thin lines and tilted packs need it.
        const hints = new Map<number, unknown>([
          [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF, BarcodeFormat.QR_CODE]],
          [DecodeHintType.TRY_HARDER, true],
        ]);
        const controls = await new BrowserMultiFormatReader(hints).decodeFromConstraints({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } }, video.current, (res) => {
          if (!res || ended) return;
          const code = res.getText();
          if (!isNew(code, Date.now())) return;
          navigator.vibrate?.(60);
          beep();
          latest.current.onCode(code);
          if (!latest.current.continuous) { ended = true; controls.stop(); latest.current.onDone(); }
        });
        stop = () => controls.stop();
        if (ended) { controls.stop(); return; }
        // Phones that can refocus by themselves are asked to; others ignore it.
        const track = (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0];
        void track?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        if (controls.switchTorch) { torchSwitch.current = controls.switchTorch.bind(controls); setTorch("off"); }
      } catch (e) {
        if (!ended) setProblem(mediaProblem(e, Boolean(navigator.mediaDevices?.getUserMedia)));
      }
    })();
    return () => { ended = true; stop?.(); };
  }, [attempt]);

  async function toggleTorch() {
    const next = torch !== "on";
    try { await torchSwitch.current?.(next); setTorch(next ? "on" : "off"); } catch { setTorch("none"); }
  }

  if (problem) return <PermissionHelp device="camera" problem={problem} onRetry={() => setAttempt((n) => n + 1)} />;
  return <div className="space-y-2">
    <div className="relative">
      <video ref={video} className="aspect-video w-full rounded-xl bg-black object-cover" muted playsInline aria-label={t("scanHint")} />
      {torch !== "none" && <Button type="button" size="icon" variant={torch === "on" ? "default" : "secondary"} className="absolute bottom-2 right-2 size-11 rounded-full" aria-pressed={torch === "on"} aria-label={t(torch === "on" ? "flashlightOff" : "flashlightOn")} onClick={toggleTorch}>
        {torch === "on" ? <FlashlightOff /> : <Flashlight />}
      </Button>}
    </div>
    <p className="text-sm text-muted-foreground">{continuous ? t("scanContinuousHint") : t("scanHint")}</p>
  </div>;
}
