import { pushReady, sendPush } from "@/lib/alerts.server";
import { closingReminderText } from "@/lib/day-closing";

const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;

/** Shops whose chosen hour has come. */
export async function shopsToRemind(day: string, hour: number) {
  if (!pushReady()) throw new Error("Phone alerts are not set up");
  const db = await admin();
  const { data, error } = await db.from("shop_profile").select("owner_id").lte("closing_reminder_hour", hour).order("owner_id").limit(501);
  if (error) throw error;
  if (data.length > 500) throw new Error("More than 500 shops use the closing reminder; split the schedule");
  const { data: closed, error: closedError } = await db.from("day_closings").select("user_id").eq("closing_date", day).is("reopened_at", null);
  if (closedError) throw closedError;
  const { data: told, error: toldError } = await db.from("sent_alerts").select("record_id").eq("kind", `closing:${day}`);
  if (toldError) throw toldError;
  const done = new Set([...closed.map((c) => c.user_id), ...told.map((r) => r.record_id)]);
  return data.filter((s) => !done.has(s.owner_id)).map((s) => ({ id: s.owner_id }));
}

/** Alerts the phones of everyone who may close this shop's day, once per day. */
export async function remindShop(owner: string, day: string) {
  const db = await admin();
  // Closed since the list was made.
  const { data: closed, error: closedError } = await db.from("day_closings").select("id").eq("user_id", owner).eq("closing_date", day).is("reopened_at", null).limit(1);
  if (closedError) throw closedError;
  if (closed.length) return { sent: 0 };
  const { data: roles, error: roleError } = await db.from("user_roles").select("user_id, role").eq("shop_owner_id", owner);
  if (roleError) throw roleError;
  const people = new Set([owner, ...roles.filter((r) => r.role === "manager" || r.role === "cashier").map((r) => r.user_id)]);
  const { data: devices, error } = await db.from("push_devices").select("id, user_id, token, lang").eq("owner_id", owner);
  if (error) throw error;
  const mine = devices.filter((d) => people.has(d.user_id));
  if (!mine.length) return { sent: 0 };
  const kind = `closing:${day}`;
  // Claimed before sending, so a repeated run cannot alert twice.
  const { error: claimError } = await db.from("sent_alerts").insert({ kind, record_id: owner, user_id: owner });
  if (claimError) { if (claimError.code === "23505") return { sent: 0 }; throw claimError; }
  let sent = 0;
  for (const d of mine) { const m = closingReminderText(d.lang === "am"); if (await sendPush(d, m.title, m.body, "/closing")) sent++; }
  // Nothing went out: the next hour tries again. Otherwise only today's mark is kept.
  const old = db.from("sent_alerts").delete().eq("user_id", owner).like("kind", "closing:%");
  const { error: cleanError } = await (sent ? old.neq("kind", kind) : old);
  if (cleanError) throw cleanError;
  return { sent };
}
