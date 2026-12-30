import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { alertState, paymentText } from "./alerts";
import { emailAppOwner, pushReady, sendPush } from "./alerts.server";

/** Tells the owner about a customer payment that staff just recorded. Each payment is announced once. */
export const notifyPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ paymentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Read as the person who saved it: a payment of another shop is simply not found.
    const { data: p } = await context.supabase.from("debt_payments").select("id, user_id, amount, method, created_at, synced_at, recorded_by_name, customers(name)").eq("id", data.paymentId).maybeSingle();
    if (!p || Date.now() - new Date(p.synced_at ?? p.created_at).getTime() > 10 * 60_000) return { sent: 0 };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: shop } = await supabaseAdmin.from("shop_profile").select("notifications").eq("owner_id", p.user_id).maybeSingle();
    const on = alertState(shop?.notifications).payment_received;
    // Only the owner is told, and not about a payment the owner recorded.
    if (context.userId === p.user_id || (!on.push && !on.email)) return { sent: 0 };
    const { error: seen } = await supabaseAdmin.from("sent_alerts").insert({ kind: "payment_received", record_id: p.id, user_id: p.user_id });
    if (seen) return { sent: 0 };
    const info = { customer: p.customers?.name ?? "", amount: p.amount, method: p.method, by: p.recorded_by_name };
    let sent = 0;
    if (on.push && pushReady()) {
      const { data: devices } = await supabaseAdmin.from("push_devices").select("id, token, lang").eq("owner_id", p.user_id).eq("user_id", p.user_id);
      for (const d of devices ?? []) { const m = paymentText(info, d.lang === "am"); if (await sendPush(d, m.title, m.body, "/credit")) sent++; }
    }
    if (on.email) { const m = paymentText(info, false); if (await emailAppOwner(p.user_id, m.title, m.body, `payment-received-${p.id}`)) sent++; }
    return { sent };
  });
