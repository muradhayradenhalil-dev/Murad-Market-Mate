import { initializeApp, getApps } from "firebase/app";
import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { workerFile } from "./app-worker";
import { firebaseConfig, pushConfigured, vapidKey, workerQuery } from "./push-config";
import { supabase } from "@/integrations/supabase/client";

export type PushStatus = "registered" | "not-configured" | "unsupported" | "open-in-new-tab" | "denied";

/** Call from a click: asks permission, registers this device and saves its token for payment reminders. */
export async function enablePush(lang: string): Promise<PushStatus> {
  if (!pushConfigured || !vapidKey) return "not-configured";
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !(await isSupported())) return "unsupported";
  if (window.top !== window.self) return "open-in-new-tab";
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const reg = await navigator.serviceWorker.register(`${workerFile()}?${workerQuery}`);
  const app = getApps()[0] ?? initializeApp(firebaseConfig);
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: reg });
  if (!token) return "denied";
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return "denied";
  const { error } = await supabase.from("push_devices").upsert({ token, lang, user_id: u.user.id }, { onConflict: "token" });
  if (error) throw error;
  return "registered";
}
