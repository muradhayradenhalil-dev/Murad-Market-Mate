import { notifyOwner } from "@lovable.dev/email-js";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/firebase_messaging";
type Device = { id: string; token: string };

export const pushReady = () => !!process.env["LOVABLE_API_KEY"] && !!process.env["FIREBASE_MESSAGING_API_KEY"];

/** Sends one phone alert; a device that no longer exists is forgotten. */
export async function sendPush(d: Device, title: string, body: string, link = "/dashboard") {
  const res = await fetch(`${GATEWAY_URL}/v1/projects/_/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`, "X-Connection-Api-Key": process.env["FIREBASE_MESSAGING_API_KEY"]!, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token: d.token, notification: { title, body }, webpush: { fcm_options: { link } } } }),
  });
  if (res.ok) return true;
  const text = await res.text();
  console.error(`FCM send failed [${res.status}]: ${text}`);
  if (res.status === 404 || (res.status === 400 && text.includes("INVALID_ARGUMENT"))) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("push_devices").delete().eq("id", d.id);
  }
  return false;
}

/** Alert emails can only reach the app's owner, so any other shop's email is never sent to them by mistake. */
export async function emailAppOwner(shopOwner: string, subject: string, text: string, key: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("platform_admins").select("user_id").eq("user_id", shopOwner).maybeSingle();
  if (!data) return false;
  return (await notifyOwner({ subject, text }, { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: key })).sent;
}
