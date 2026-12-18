import { createFileRoute } from "@tanstack/react-router";
import { notifyOwner } from "@lovable.dev/email-js";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { fetchAll } from "@/lib/pagination";
import { dailySummary, summaryText, type SummaryMovement, type SummaryPayment, type SummarySale } from "@/lib/daily-summary";

/** Daily 6 PM (Ethiopia) email to the project owner summarizing the shop's day. */
export const Route = createFileRoute("/api/public/jobs/daily-summary")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const body = (await request.json().catch(() => ({}))) as { owner_id?: string; test?: boolean };
        const owner = body.owner_id;
        if (!owner) return new Response("owner_id required", { status: 400 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
        const [sales, moves, pays] = await Promise.all([
          fetchAll<SummarySale>((a, b) => db.from("sales").select("payment_method, sale_items(quantity, quantity_precise, line_total_birr, unit_price, unit_cost)").eq("user_id", owner).eq("sale_date", day).order("id").range(a, b)),
          fetchAll<SummaryMovement>((a, b) => db.from("stock_movements").select("product_id, kind, quantity").eq("user_id", owner).eq("moved_on", day).order("id").range(a, b)),
          fetchAll<SummaryPayment>((a, b) => db.from("debt_payments").select("amount, method").eq("user_id", owner).eq("paid_on", day).order("id").range(a, b)),
        ]);
        const ids = [...new Set(moves.map((m) => m.product_id))];
        const names: Record<string, string> = {};
        if (ids.length) {
          const { data } = await db.from("products").select("id, name").in("id", ids.slice(0, 500));
          for (const p of data ?? []) names[p.id] = p.name;
        }
        const result = await notifyOwner(
          { subject: `${body.test ? "[Test] " : ""}Murad Shop daily summary — ${day}`, text: summaryText(day, dailySummary(sales, moves, pays), names) },
          { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `daily-summary-${owner}-${day}${body.test ? `-test-${Date.now()}` : ""}` },
        );
        return Response.json(result);
      },
    },
  },
});
