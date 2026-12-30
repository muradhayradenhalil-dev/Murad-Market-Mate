import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { recurringReminders } from "@/lib/recurring-reminders";
import { fetchAll } from "@/lib/pagination";
import { creditDeadlineReminders } from "@/lib/customer-statements";
import { creditAgePushAlerts, creditAgingReport, customerBalances, latestPromises, promiseStatus, promisesToFollow, type DebtPaymentLike, type DebtSaleLike, type PaymentAllocationLike } from "@/lib/finance";
import { alertAudience, alertState, lowStockText } from "@/lib/alerts";
import { emailAppOwner, pushReady, sendPush } from "@/lib/alerts.server";
import type { Database } from "@/integrations/supabase/types";

/** Daily job: fixed expenses, Equb, credit deadlines and one alert when unpaid credit reaches day 25, plus products that newly ran low. */
export const Route = createFileRoute("/api/public/jobs/payment-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        if (!pushReady()) return new Response("Push not configured", { status: 500 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: devices, error } = await supabaseAdmin.from("push_devices").select("id, owner_id, user_id, token, lang");
        if (error) throw error;
        const { data: shops, error: shopError } = await supabaseAdmin.from("shop_profile").select("owner_id, notifications");
        if (shopError) throw shopError;
        const { data: roles, error: roleError } = await supabaseAdmin.from("user_roles").select("user_id, shop_owner_id, role");
        if (roleError) throw roleError;
        const { data: managerRules, error: ruleError } = await supabaseAdmin.from("shop_role_permissions").select("owner_id, see_credit, edit_stock").eq("role", "manager");
        if (ruleError) throw ruleError;
        const alerts = new Map((shops ?? []).map((s) => [s.owner_id, alertState(s.notifications)]));
        const owners = [...new Set([...devices.map((d) => d.owner_id), ...[...alerts].filter(([, a]) => a.overdue_credit.email || a.low_stock.email).map(([id]) => id)])];
        if (!owners.length) return Response.json({ sent: 0 });
        const rules = await fetchAll<Database["public"]["Tables"]["recurring_rules"]["Row"]>((a, b) =>
          supabaseAdmin.from("recurring_rules").select("*").in("user_id", owners).eq("authorized", true).eq("enabled", true).order("id").range(a, b));
        // Shop day in Ethiopia (UTC+3).
        const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
        let sent = 0;
        for (const owner of owners) {
          const on = alerts.get(owner) ?? alertState(null);
          const mine = devices.filter((d) => d.owner_id === owner).map((d) => ({
            ...d,
            may: alertAudience(d.user_id === owner ? "owner" : roles.find((r) => r.user_id === d.user_id && r.shop_owner_id === owner)?.role, managerRules.find((r) => r.owner_id === owner)),
          }));
          sent += await lowStockAlerts(owner, on.low_stock, mine.filter((d) => d.may.stock), today);
          const { data: credit, error: creditError } = await supabaseAdmin.rpc("customer_credit_deadlines", { p_today: today, p_owner: owner });
          if (creditError) throw creditError;
          // One complete set of debt records powers both installment reminders and per-customer credit age.
          const { data: shopCustomers, error: customerError } = await supabaseAdmin.from("customers").select("*").eq("user_id", owner).eq("archived", false);
          if (customerError) throw customerError;
          const activeCustomers = shopCustomers ?? [];
          let installments: { id: string; name: string; amount: number; next: string; status: string }[] = [];
          let ageAlerts: ReturnType<typeof creditAgePushAlerts> = [];
          if (activeCustomers.length) {
            const ids = activeCustomers.map((c) => c.id);
            const [creditSales, creditPayments, allocations] = await Promise.all([
              fetchAll<DebtSaleLike>((a, b) => supabaseAdmin.from("sales").select("id, customer_id, payment_method, sale_date, created_at, sale_items(id, created_at, item_name, quantity, unit_price, unit_cost, quantity_precise, line_total_birr)").eq("payment_method", "credit").in("customer_id", ids).order("id").range(a, b)),
              fetchAll<DebtPaymentLike>((a, b) => supabaseAdmin.from("debt_payments").select("id, customer_id, amount, paid_on, created_at").in("customer_id", ids).order("id").range(a, b)),
              fetchAll<PaymentAllocationLike>((a, b) => supabaseAdmin.from("payment_allocations").select("payment_id, sale_item_id, amount").eq("user_id", owner).order("payment_id").order("sale_item_id").range(a, b)),
            ]);
            ageAlerts = creditAgePushAlerts(creditAgingReport(activeCustomers, creditSales, creditPayments, today, allocations));
            const planned = activeCustomers.filter((c) => c.installment_amount != null);
            if (planned.length) {
              installments = creditDeadlineReminders(planned, customerBalances(ids, creditSales, creditPayments, activeCustomers), today, creditPayments)
                .filter((r) => r.kind === "installment")
                .map((r) => ({ id: r.id, name: r.name, amount: r.amount, next: r.due, status: r.status }));
            }
          }
          // Promises that fall due today; while an unpaid promise is still ahead, that customer is not announced.
          // Every promise is read first: a newer, earlier date must replace an older one that is still ahead.
          const allPromises = await fetchAll<{ id: string; customer_id: string; amount: number; promised_on: string; made_on: string; created_at: string; customers: { name: string } | null }>((a, b) =>
            supabaseAdmin.from("payment_promises").select("id, customer_id, amount, promised_on, made_on, created_at, customers(name)").eq("user_id", owner).order("id").range(a, b));
          const current = latestPromises(allPromises).filter((p) => p.promised_on >= today);
          const paused = new Set<string>();
          let promised: { name: string; amount: number; next: string; status: string }[] = [];
          if (current.length) {
            const { data: promisePays, error: payError } = await supabaseAdmin.from("debt_payments").select("customer_id, amount, paid_on").in("customer_id", current.map((p) => p.customer_id)).gte("paid_on", current.map((p) => p.made_on).sort()[0] ?? today);
            if (payError) throw payError;
            for (const p of current) if (promiseStatus(p, promisePays ?? [], today).status === "upcoming") paused.add(p.customer_id);
            promised = promisesToFollow(current, promisePays ?? [], today).dueToday.map((r) => ({ name: `${r.promise.customers?.name ?? ""} (ቃል)`, amount: Number(r.promise.amount), next: today, status: "due" }));
          }
          const creditItems = [
            ...promised,
            ...(credit ?? []).filter((c) => !paused.has(c.customer_id)).map((c) => ({ name: c.customer_name, amount: Number(c.balance), next: c.due_on, status: c.due_on < today ? "overdue" : "due" })),
            ...installments.filter((c) => !paused.has(c.id)),
            ...ageAlerts.filter((c) => !paused.has(c.id)).map((c) => ({ name: c.name, amount: c.balance, next: today, status: "credit25" })),
          ];
          const ownPayments = recurringReminders(rules.filter((r) => r.user_id === owner), today);
          // Rent and Equb reminders have no switch of their own; the switch covers customer credit only.
          for (const d of mine) {
            const pushed = message([...(on.overdue_credit.push && d.may.credit ? creditItems : []), ...(d.may.money ? ownPayments : [])]);
            if (pushed && (await sendPush(d, ...pushed(d.lang === "am")))) sent++;
          }
          const mailed = on.overdue_credit.email ? message(creditItems, 50) : null;
          if (mailed && (await emailAppOwner(owner, ...mailed(false), `overdue-credit-${owner}-${today}`))) sent++;
        }
        return Response.json({ sent });
      },
    },
  },
});

type Item = { name: string; amount: number; next: string; status: string };

/** Title and lines of one alert in the device's language; null when there is nothing to say. */
function message(items: Item[], lines = 4) {
  if (!items.length) return null;
  const overdue = items.filter((i) => i.status === "overdue").length;
  const age25 = items.filter((i) => i.status === "credit25").length;
  return (am: boolean): [string, string] => [
    overdue
      ? (am ? `${overdue} ያለፈበት ክፍያ` : `${overdue} overdue payment${overdue > 1 ? "s" : ""}`)
      : age25
        ? (am ? `${age25} ዱቤ 25 ቀን ሆነ` : `${age25} credit${age25 > 1 ? "s" : ""} reached 25 days`)
        : (am ? "የሚመጡ ክፍያዎች" : "Payments due soon"),
    items.slice(0, lines).map((i) => {
      const timing = i.status === "credit25" ? (am ? "25 ቀን · 5 ቀን ቀርቶ 30 ቀን" : "25 days old · 5 days to day 30") : i.next;
      return `${i.name} · ${i.amount.toFixed(2)} · ${timing}`;
    }).join("\n"),
  ];
}

/** Each product is announced once when it runs low, and again only after it was restocked. */
async function lowStockAlerts(owner: string, on: { push: boolean; email: boolean }, devices: { id: string; token: string; lang: string }[], today: string) {
  if (!on.push && !on.email) return 0;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const products = await fetchAll<{ id: string; name: string; stock: number; low_stock_alert: number }>((a, b) => supabaseAdmin.from("products").select("id, name, stock, low_stock_alert").eq("user_id", owner).order("id").range(a, b));
  const now = products.filter((p) => Number(p.stock) <= Math.max(Number(p.low_stock_alert), 0));
  const told = await fetchAll<{ record_id: string }>((a, b) => supabaseAdmin.from("sent_alerts").select("record_id").eq("kind", "low_stock").eq("user_id", owner).order("record_id").range(a, b));
  const lowIds = new Set(now.map((p) => p.id));
  const restocked = told.filter((r) => !lowIds.has(r.record_id)).map((r) => r.record_id);
  for (let i = 0; i < restocked.length; i += 100) {
    const { error } = await supabaseAdmin.from("sent_alerts").delete().eq("kind", "low_stock").in("record_id", restocked.slice(i, i + 100));
    if (error) throw error;
  }
  const known = new Set(told.map((r) => r.record_id));
  const fresh = now.filter((p) => !known.has(p.id));
  if (!fresh.length) return 0;
  let sent = 0;
  if (on.push) for (const d of devices) { const m = lowStockText(fresh, d.lang === "am"); if (await sendPush(d, m.title, m.body, "/inventory")) sent++; }
  if (on.email) { const m = lowStockText(fresh, false, 50); if (await emailAppOwner(owner, m.title, m.body, `low-stock-${owner}-${today}`)) sent++; }
  // Marked only after at least one alert went out, so a failed send is tried again the next day.
  if (sent) {
    const { error } = await supabaseAdmin.from("sent_alerts").insert(fresh.map((p) => ({ kind: "low_stock", record_id: p.id, user_id: owner })));
    if (error) throw error;
  }
  return sent;
}
