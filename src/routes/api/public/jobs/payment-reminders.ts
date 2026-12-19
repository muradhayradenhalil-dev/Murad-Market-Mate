import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { recurringReminders } from "@/lib/recurring-reminders";
import { fetchAll } from "@/lib/pagination";
import { creditDeadlineReminders } from "@/lib/customer-statements";
import { customerBalances, promisesToFollow, type SaleLike } from "@/lib/finance";
import type { Database } from "@/integrations/supabase/types";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/firebase_messaging";

/** Daily job: push a reminder to each shop's devices for fixed expenses / Equb due within 3 days or overdue. */
export const Route = createFileRoute("/api/public/jobs/payment-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const lovableKey = process.env["LOVABLE_API_KEY"];
        const fcmKey = process.env["FIREBASE_MESSAGING_API_KEY"];
        if (!lovableKey || !fcmKey) return new Response("Push not configured", { status: 500 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: devices, error } = await supabaseAdmin.from("push_devices").select("id, owner_id, token, lang");
        if (error) throw error;
        if (!devices?.length) return Response.json({ sent: 0 });
        const owners = [...new Set(devices.map((d) => d.owner_id))];
        const rules = await fetchAll<Database["public"]["Tables"]["recurring_rules"]["Row"]>((a, b) =>
          supabaseAdmin.from("recurring_rules").select("*").in("user_id", owners).eq("authorized", true).eq("enabled", true).order("id").range(a, b));
        // Shop day in Ethiopia (UTC+3).
        const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
        let sent = 0;
        for (const owner of owners) {
          const { data: credit, error: creditError } = await supabaseAdmin.rpc("customer_credit_deadlines", { p_today: today, p_owner: owner });
          if (creditError) throw creditError;
          // Repayment-plan installments due soon; customers with a zero balance drop out.
          const { data: planned, error: planError } = await supabaseAdmin.from("customers").select("*").eq("user_id", owner).eq("archived", false).not("installment_amount", "is", null);
          if (planError) throw planError;
          let installments: { name: string; amount: number; next: string; status: string }[] = [];
          if (planned?.length) {
            const ids = planned.map((c) => c.id);
            const planSales = await fetchAll<SaleLike>((a, b) => supabaseAdmin.from("sales").select("id, customer_id, payment_method, sale_date, sale_items(quantity, unit_price, unit_cost, quantity_precise, line_total_birr)").eq("payment_method", "credit").in("customer_id", ids).order("id").range(a, b));
            const planPays = await fetchAll<{ customer_id: string; amount: number; paid_on: string }>((a, b) => supabaseAdmin.from("debt_payments").select("id, customer_id, amount, paid_on").in("customer_id", ids).order("id").range(a, b));
            installments = creditDeadlineReminders(planned, customerBalances(ids, planSales, planPays, planned), today, planPays)
              .filter((r) => r.kind === "installment")
              .map((r) => ({ name: r.name, amount: r.amount, next: r.due, status: r.status }));
          }
          // Promises to pay that fall due today and are not yet covered by payments.
          const { data: duePromises, error: promiseError } = await supabaseAdmin.from("payment_promises").select("id, customer_id, amount, promised_on, made_on, customers(name)").eq("user_id", owner).eq("promised_on", today);
          if (promiseError) throw promiseError;
          let promised: { name: string; amount: number; next: string; status: string }[] = [];
          if (duePromises?.length) {
            const { data: promisePays, error: payError } = await supabaseAdmin.from("debt_payments").select("customer_id, amount, paid_on").in("customer_id", [...new Set(duePromises.map((p) => p.customer_id))]).gte("paid_on", duePromises.map((p) => p.made_on).sort()[0] ?? today);
            if (payError) throw payError;
            promised = promisesToFollow(duePromises, promisePays ?? [], today).dueToday.map((r) => ({ name: `${r.promise.customers?.name ?? ""} (ቃል)`, amount: Number(r.promise.amount), next: today, status: "due" }));
          }
          const items = [...promised, ...recurringReminders(rules.filter((r) => r.user_id === owner), today), ...(credit ?? []).map((c) => ({ name: c.customer_name, amount: Number(c.balance), next: c.due_on, status: c.due_on < today ? "overdue" : "due" })), ...installments];
          if (!items.length) continue;
          const overdue = items.filter((i) => i.status === "overdue").length;
          for (const d of devices.filter((x) => x.owner_id === owner)) {
            const am = d.lang === "am";
            const title = overdue
              ? (am ? `${overdue} ያለፈበት ክፍያ` : `${overdue} overdue payment${overdue > 1 ? "s" : ""}`)
              : (am ? "የሚመጡ ክፍያዎች" : "Payments due soon");
            const body = items.slice(0, 4).map((i) => `${i.name} · ${i.amount.toFixed(2)} Br · ${i.next}`).join("\n");
            const res = await fetch(`${GATEWAY_URL}/v1/projects/_/messages:send`, {
              method: "POST",
              headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": fcmKey, "Content-Type": "application/json" },
              body: JSON.stringify({ message: { token: d.token, notification: { title, body }, webpush: { fcm_options: { link: "/dashboard" } } } }),
            });
            if (res.ok) { sent++; continue; }
            const text = await res.text();
            console.error(`FCM send failed [${res.status}]: ${text}`);
            if (res.status === 404 || (res.status === 400 && text.includes("INVALID_ARGUMENT"))) {
              await supabaseAdmin.from("push_devices").delete().eq("id", d.id);
            }
          }
        }
        return Response.json({ sent });
      },
    },
  },
});
