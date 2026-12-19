import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AdvisorQuotaError, askGemini, canUseAdvisor, loadAdvisorSnapshot } from "./advisor.server";

export type AdvisorReply = { answer: string; error?: "not_allowed" | "quota" | "failed" };

const input = z.object({
  question: z.string().trim().min(1).max(1000),
  lang: z.enum(["en", "am"]),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).max(12),
});

export const askAdvisor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data, context }): Promise<AdvisorReply> => {
    if (!(await canUseAdvisor(context.supabase))) return { answer: "", error: "not_allowed" };
    try {
      const snapshot = await loadAdvisorSnapshot(context.supabase);
      const answer = await askGemini(snapshot, data.question, data.history, data.lang);
      return answer ? { answer } : { answer: "", error: "failed" };
    } catch (e) {
      console.error("advisor failed", e instanceof Error ? e.message : e);
      return { answer: "", error: e instanceof AdvisorQuotaError ? "quota" : "failed" };
    }
  });

export const transcribeAdvisor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    audio: z.string().min(1400).max(2_800_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
    mimeType: z.enum(["audio/webm", "audio/mp4", "audio/ogg"]),
    lang: z.enum(["en", "am"]),
  }).parse(d))
  .handler(async ({ data, context }): Promise<AdvisorReply> => {
    if (!(await canUseAdvisor(context.supabase))) return { answer: "", error: "not_allowed" };
    try {
      const { transcribeAdvisorAudio } = await import("./advisor.server");
      const answer = await transcribeAdvisorAudio(data.audio, data.mimeType, data.lang);
      return answer ? { answer } : { answer: "", error: "failed" };
    } catch (e) {
      const status = e && typeof e === "object" && "status" in e ? e.status : null;
      return { answer: "", error: status === 429 ? "quota" : "failed" };
    }
  });
