import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { upcomingPayments } from "@/lib/finance";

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
        const [fixed, groups, entries] = await Promise.all([
          supabaseAdmin.from("fixed_expenses").select("*").in("user_id", owners),
          supabaseAdmin.from("equb_groups").select("*").in("user_id", owners),
          supabaseAdmin.from("equb_entries").select("group_id, kind, entry_date, account_id, user_id").in("user_id", owners).eq("kind", "contribution"),
        ]);
        if (fixed.error || groups.error || entries.error) throw fixed.error ?? groups.error ?? entries.error;
        // Shop day in Ethiopia (UTC+3).
        const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
        let sent = 0;
        for (const owner of owners) {
          const items = upcomingPayments(
            (fixed.data ?? []).filter((f) => f.user_id === owner),
            (groups.data ?? []).filter((g) => g.user_id === owner),
            (entries.data ?? []).filter((e) => e.user_id === owner),
            today,
          );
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
