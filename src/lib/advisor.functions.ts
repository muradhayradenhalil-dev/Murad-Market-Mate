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
