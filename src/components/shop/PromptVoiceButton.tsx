import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { transcribeAdvisor } from "@/lib/advisor.functions";
import { useI18n } from "@/lib/i18n";
import { mediaProblem, type MediaProblem } from "@/lib/device-permissions";
import { claimMicrophone, releaseMicrophone } from "@/lib/microphone-session";
import { PermissionHelp } from "./PermissionHelp";

export function PromptVoiceButton({ disabled, onText, onActive }: { disabled: boolean; onText: (text: string) => void; onActive: (active: boolean) => void }) {
  const { t, lang } = useI18n();
  const transcribe = useServerFn(transcribeAdvisor);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const [error, setError] = useState("");
  const owner = useRef(Symbol("prompt"));
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(false);
  const latestText = useRef(onText);
  useEffect(() => { latestText.current = onText; });
  function cleanup() {
    if (timer.current) clearTimeout(timer.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    releaseMicrophone(owner.current);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorder.current) { recorder.current.onstop = null; if (recorder.current.state !== "inactive") recorder.current.stop(); }
      cleanup();
    };
  }, []);
  const send = useMutation({
    mutationFn: (data: { audio: string; mimeType: "audio/webm" | "audio/mp4" | "audio/ogg"; lang: "am" | "en" }) => transcribe({ data }),
    onSuccess: (result) => {
      if (!mounted.current) return;
      if (result.error) setError(t(result.error === "quota" ? "advisorQuota" : "promptVoiceFailed"));
      else latestText.current(result.answer);
    },
    onError: () => { if (mounted.current) setError(t("promptVoiceFailed")); },
  });
  useEffect(() => { onActive(starting || recording || send.isPending); }, [starting, recording, send.isPending, onActive]);
  async function start() {
    if (starting || recording || send.isPending || disabled) return;
    setProblem(null); setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setProblem("unsupported"); return; }
    if (!claimMicrophone(owner.current)) { setProblem("busy"); return; }
    setStarting(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { media.getTracks().forEach((track) => track.stop()); releaseMicrophone(owner.current); return; }
      stream.current = media;
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) { cleanup(); setProblem("unsupported"); return; }
      const rec = new MediaRecorder(media, { mimeType: mime, audioBitsPerSecond: 64000 });
      recorder.current = rec;
      const parts: Blob[] = [];
      rec.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
      rec.onerror = () => { rec.onstop = null; cleanup(); setRecording(false); setError(t("promptVoiceFailed")); };
      rec.onstop = async () => {
        cleanup(); setRecording(false);
        if (!mounted.current) return;
        const blob = new Blob(parts, { type: mime });
        if (blob.size < 1024 || blob.size > 2_000_000) { setError(t("promptVoiceRetry")); return; }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (!mounted.current) return;
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        send.mutate({ audio: btoa(binary), mimeType: mime.split(";")[0] as "audio/webm" | "audio/mp4" | "audio/ogg", lang });
      };
      rec.start(); setRecording(true);
      timer.current = setTimeout(() => { if (rec.state === "recording") rec.stop(); }, 60_000);
    } catch (e) { cleanup(); if (mounted.current) setProblem(mediaProblem(e)); }
    finally { if (mounted.current) setStarting(false); }
  }
  return <>
    <Button type="button" variant={recording ? "destructive" : "outline"} className="h-12 shrink-0 gap-1.5 px-3 text-xs"
      disabled={disabled || starting || send.isPending} aria-label={t(recording ? "promptVoiceStop" : "promptVoiceStart")} aria-pressed={recording}
      onClick={() => recording ? recorder.current?.stop() : void start()}>
      {starting || send.isPending ? <Loader2 className="animate-spin" /> : recording ? <Square className="size-4" /> : <Mic />}
      <span>{t(recording ? "promptVoiceStop" : "promptVoiceStart")}</span>
    </Button>
    {(recording || send.isPending || problem || error) && <div className="order-last col-span-3 space-y-2">
      {recording && <p role="status" className="text-sm text-primary">{t("promptVoiceListening")}</p>}
      {send.isPending && <p role="status" className="text-sm text-muted-foreground">{t("promptVoiceTranscribing")}</p>}
      {problem && <PermissionHelp device="microphone" problem={problem} onRetry={() => void start()} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>}
  </>;
}
