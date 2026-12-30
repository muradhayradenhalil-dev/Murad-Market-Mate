import { useLocation } from "@tanstack/react-router";
import type { MediaProblem } from "@/lib/device-permissions";
import { PermissionHelp } from "./PermissionHelp";
import { useQueryClient } from "@tanstack/react-query";
import { Mic, MicOff, PhoneOff, Sparkles, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLiveVoice, type LiveEvent } from "@/hooks/use-live-voice";
import { supabase } from "@/integrations/supabase/client";
import { currencyWord } from "@/lib/format";
import { useI18n, type DictKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Line = { role: "user" | "assistant"; text: string };
type Op = {
  id: string;
  status: "awaiting_confirmation" | "executing" | "succeeded" | "failed" | "cancelled";
  error?: string;
  proposal:
    | { kind: "sale"; payment_method: string; total: number; items: { item_name: string; quantity: number; unit: string; unit_price: number; line_total?: number }[] }
    | { kind: "delete_sale"; sale_id: string; date: string; total: number; customer: string | null }
    | { kind: "expense"; amount: number; category: string; description: string | null }
    | { kind: "new_product"; product_name: string; unit: string; quantity: number; unit_cost: number; unit_price: number }
    | { kind: "stock_in"; product_name: string; quantity: number };
};

const STATUS: Record<Op["status"], DictKey> = {
  awaiting_confirmation: "voiceAwaiting",
  executing: "voiceSaving",
  succeeded: "voiceSaved",
  failed: "voiceFailed",
  cancelled: "voiceCancelled",
};

export function VoiceAssistant() {
  const { t, lang } = useI18n();
  const br = currencyWord(lang);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [ops, setOps] = useState<Op[]>([]);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? ""));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setToken(session?.access_token ?? ""));
    return () => data.subscription.unsubscribe();
  }, []);

  const onEvent = useCallback(
    (event: LiveEvent) => {
      const role = event.type === "session.input_transcript.delta" ? "user" : event.type === "session.output_transcript.delta" ? "assistant" : null;
      if (role && typeof event["delta"] === "string") {
        const delta = event["delta"];
        setLines((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === role) return [...prev.slice(0, -1), { role, text: last.text + delta }];
          return [...prev.slice(-20), { role, text: delta }];
        });
      }
      if (event.type === "app.shop.update" && event["operation"]) {
        const op = event["operation"] as Op;
        setOps((prev) => [op, ...prev.filter((o) => o.id !== op.id)].slice(0, 5));
        if (op.status === "succeeded") void qc.invalidateQueries();
      }
    },
    [qc],
  );

  const voice = useLiveVoice({ onEvent, startPayload: { token } });
  const idle = voice.status === "idle" || voice.status === "closed";

  function start() {
    setLines([]);
    setOps([]);
    voice.start();
  }

  const onAdvisor = useLocation({ select: (l) => l.pathname === "/advisor" });
  return (
    <>
      <audio ref={voice.audioRef} className="hidden" />
      {/* On the advisor page its own "Ask by voice" button is the only microphone, so the two are never side by side. */}
      {!open && !onAdvisor && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("voiceAssistant")}
          className={cn(
            "fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 flex w-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2 text-center text-[10px] font-bold leading-tight surface-hero shadow-lg print:hidden md:bottom-6",
            !idle && "ring-4 ring-primary/40 animate-pulse",
          )}
        >
          <Mic className="size-5 shrink-0" />
          <span>{t("voiceAssistant")}</span>
        </button>
      )}
      {open && (
        <section className="fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 max-h-[70vh] overflow-y-auto rounded-2xl border bg-card p-4 shadow-xl print:hidden sm:left-auto sm:right-4 sm:w-96 md:bottom-6">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold">
              <Sparkles className="size-4 text-primary" /> {t("voiceAssistant")}
            </p>
            <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label={t("voiceClose")}>
              <X />
            </Button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{t("voiceHint")}</p>

          <p role="status" className="mt-3 text-xs font-semibold text-primary">
            {voice.status === "connecting" ? t("voiceConnecting") : voice.status === "connected" ? t("voiceListening") : null}
          </p>
          {voice.error?.startsWith("mic:") ? <div className="mt-2"><PermissionHelp device="microphone" problem={voice.error.slice(4) as MediaProblem} /></div> : voice.error ? <p role="alert" className="mt-1 text-sm text-destructive">{voice.error}</p> : null}

          {lines.length > 0 && (
            <div className="mt-3 space-y-2 text-sm">
              {lines.slice(-6).map((l, i) => (
                <p key={i} className={cn("rounded-xl px-3 py-2", l.role === "user" ? "ml-6 bg-secondary" : "mr-6 bg-muted")}>
                  <span className="block text-[10px] font-bold uppercase text-muted-foreground">{l.role === "user" ? t("voiceYou") : t("voiceAssistantLabel")}</span>
                  {l.text}
                </p>
              ))}
            </div>
          )}

          {ops.map((op) => (
            <div key={op.id} className={cn("mt-3 rounded-xl border p-3 text-sm", op.status === "succeeded" && "border-primary", op.status === "failed" && "border-destructive")}>
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>{t(op.proposal.kind === "delete_sale" ? "delete" : op.proposal.kind === "sale" ? "voiceSale" : op.proposal.kind === "expense" ? "voiceExpense" : op.proposal.kind === "new_product" ? "newVoiceProduct" : "voiceStockIn")}</span>
                <span className="text-xs">{t(STATUS[op.status])}</span>
              </div>
              {op.proposal.kind === "sale" && (
                <ul className="mt-1 text-muted-foreground">
                  {op.proposal.items.map((it, i) => (
                    <li key={i}>{it.quantity} {it.unit} × {it.item_name} @ {it.unit_price} {br}{it.line_total != null ? ` = ${it.line_total.toFixed(2)} ${br}` : ""}</li>
                  ))}
                  <li className="font-semibold text-foreground">{op.proposal.total.toFixed(2)} {br} · {op.proposal.payment_method}</li>
                </ul>
              )}
              {op.proposal.kind === "delete_sale" && <p>{op.proposal.date} · {op.proposal.customer} · {op.proposal.total} {br}</p>}
              {op.proposal.kind === "expense" && (
                <p className="mt-1 text-muted-foreground">{op.proposal.amount.toFixed(2)} {br} · {op.proposal.category}{op.proposal.description ? ` · ${op.proposal.description}` : ""}</p>
              )}
              {op.proposal.kind === "stock_in" && <p className="mt-1 text-muted-foreground">+{op.proposal.quantity} · {op.proposal.product_name}</p>}
              {op.proposal.kind === "new_product" && <p className="mt-1 text-muted-foreground">{op.proposal.product_name} · +{op.proposal.quantity} {op.proposal.unit} · {t("unitCost")}: {op.proposal.unit_cost} {br} · {t("unitPrice")}: {op.proposal.unit_price} {br}</p>}
              {op.error && <p className="mt-1 text-destructive">{op.error}</p>}
            </div>
          ))}

          <div className="mt-4 flex flex-wrap gap-2">
            {idle ? (
              <Button variant="hero" onClick={start} disabled={!token}>
                <Mic /> {t("voiceStart")}
              </Button>
            ) : (
              <>
                <Button variant="outline" disabled={voice.status !== "connected"} onClick={() => voice.setMuted(!voice.muted)}>
                  {voice.muted ? <Mic /> : <MicOff />} {voice.muted ? t("voiceUnmute") : t("voiceMute")}
                </Button>
                <Button variant="destructive" disabled={voice.status === "stopping"} onClick={voice.stop}>
                  <PhoneOff /> {t("voiceEnd")}
                </Button>
              </>
            )}
            {voice.playbackBlocked && (
              <Button variant="outline" onClick={voice.resumePlayback}>
                <Volume2 /> {t("voicePlay")}
              </Button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
