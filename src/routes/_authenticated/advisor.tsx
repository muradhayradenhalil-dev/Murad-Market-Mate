import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PromptVoiceButton } from "@/components/shop/PromptVoiceButton";
import { PageHeader } from "@/components/shop/AppShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AdvisorTurn } from "@/lib/advisor";
import { askAdvisor } from "@/lib/advisor.functions";
import { useI18n, type DictKey } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/advisor")({
  head: () => ({ meta: [
    { title: "AI advisor — Murad Market Mate" },
    { name: "description", content: "Ask for advice on sales, stock, customer credit and prices, based on your shop's own figures." },
    { property: "og:title", content: "AI advisor — Murad Market Mate" },
    { property: "og:description", content: "Ask for advice on sales, stock, customer credit and prices, based on your shop's own figures." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AdvisorPage,
});

const STARTERS: DictKey[] = ["advisorQ1", "advisorQ2", "advisorQ3", "advisorQ4"];

function AdvisorPage() {
  const { t, lang } = useI18n();
  const ask = useServerFn(askAdvisor);
  const [turns, setTurns] = useState<AdvisorTurn[]>([]);
  const [text, setText] = useState("");
  const [voiceActive, setVoiceActive] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const send = useMutation({
    mutationFn: (question: string) => ask({ data: { question, lang, history: turns.slice(-12) } }),
    onMutate: (question) => { setFailed(null); setText(""); setTurns((p) => [...p, { role: "user", text: question }]); },
    onSuccess: (reply, question) => {
      if (reply.error) return fail(question, reply.error === "not_allowed" ? t("advisorNotAllowed") : reply.error === "quota" ? t("advisorQuota") : t("advisorError"));
      setTurns((p) => [...p, { role: "assistant", text: reply.answer }]);
    },
    onError: (_e, question) => fail(question, t("advisorError")),
  });
  // A failed question goes back into the box so it can be sent again without retyping.
  function fail(question: string, message: string) {
    setTurns((p) => (p[p.length - 1]?.role === "user" ? p.slice(0, -1) : p));
    setText(question);
    setFailed(message);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (q && !send.isPending && !voiceActive) send.mutate(q);
  }
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns.length, send.isPending]);

  return <div className="space-y-4 pb-36 md:pb-0">
    <PageHeader title={t("advisor")} subtitle={t("advisorSubtitle")} action={turns.length > 0 ? <Button variant="outline" size="sm" onClick={() => { setTurns([]); setFailed(null); }} disabled={send.isPending || voiceActive}>{t("advisorClear")}</Button> : undefined} />
    {turns.length === 0 && <section className="space-y-3 rounded-xl border bg-card p-4 shadow-soft" aria-labelledby="advisor-start">
      <h2 id="advisor-start" className="flex items-center gap-2 font-bold"><Sparkles className="size-4 shrink-0 text-primary" />{t("advisorStart")}</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {STARTERS.map((k) => <Button key={k} variant="secondary" className="h-auto justify-start whitespace-normal py-3 text-left" disabled={send.isPending || voiceActive} onClick={() => send.mutate(t(k))}>{t(k)}</Button>)}
      </div>
    </section>}
    <ol className="space-y-3" aria-live="polite">
      {turns.map((m, i) => <li key={i} className={m.role === "user" ? "ml-auto max-w-[85%] rounded-2xl bg-primary px-4 py-3 text-primary-foreground" : "mr-auto max-w-[92%] rounded-2xl border bg-card px-4 py-3 shadow-soft"}>
        <p className="text-xs font-semibold opacity-70">{m.role === "user" ? t("advisorYou") : t("advisor")}</p>
        <p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p>
      </li>)}
      {send.isPending && <li className="mr-auto rounded-2xl border bg-card px-4 py-3 text-muted-foreground" role="status">{t("advisorThinking")}</li>}
    </ol>
    {failed && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{failed}</p>}
    <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
      <Textarea aria-label={t("advisorPlaceholder")} placeholder={t("advisorPlaceholder")} value={text} maxLength={1000} rows={2} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
      <PromptVoiceButton disabled={send.isPending} onActive={setVoiceActive} onText={(value) => setText((old) => `${old}${old.trim() ? " " : ""}${value}`.slice(0, 1000))} />
      <Button type="submit" size="icon" className="size-12 shrink-0" disabled={send.isPending || voiceActive || !text.trim()} aria-label={t("advisorAsk")}><Send /></Button>
    </form>
    <p className="text-xs text-muted-foreground">{t("advisorNote")}</p>
    <p className="text-xs text-muted-foreground">{t("promptVoiceHint")}</p>
    <div ref={end} />
  </div>;
}
