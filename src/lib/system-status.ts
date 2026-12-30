import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { failureKind, isOldVersionError, type Trouble } from "./failure";

type Status = { trouble: Trouble | null; newVersion: boolean };
const CLEAR: Status = { trouble: null, newVersion: false };
let status = CLEAR;
const listeners = new Set<() => void>();
function set(next: Partial<Status>) {
  const merged = { ...status, ...next };
  if (merged.trouble === status.trouble && merged.newVersion === status.newVersion) return;
  status = merged;
  listeners.forEach((l) => l());
}
export const getTrouble = () => (typeof navigator !== "undefined" && !navigator.onLine ? "offline" : status.trouble);
export const noteNewVersion = () => set({ newVersion: true });

export function useSystemStatus() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => status, () => CLEAR);
}

/** A phone can be on Wi-Fi without internet, so the app's own address is asked too. */
async function siteAnswers() {
  try {
    await fetch(`/favicon.png?check=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) });
    return true;
  } catch { return false; }
}

async function diagnose(): Promise<Trouble | null> {
  if (!navigator.onLine) return "offline";
  try {
    const { error, status: code } = await supabase.rpc("shop_role").abortSignal(AbortSignal.timeout(10_000));
    if (!error) return null;
    if (code === 0 && !(await siteAnswers())) return "offline";
    // The question needs only a signed-in person; a plain refusal means nobody is signed in.
    return failureKind({ message: error.message, code: error.code, status: code }) ?? "signin";
  } catch (e) {
    return (await siteAnswers()) ? failureKind(e) ?? "server" : "offline";
  }
}

let running: Promise<Trouble | null> | null = null;
/** Asks the backend whether saving works right now and shows the answer on every page. */
export function checkSystem() {
  running ??= diagnose().then((trouble) => { set({ trouble }); return trouble; }).finally(() => { running = null; });
  return running;
}

/** Called with any failed load or save; only a service fault starts a check. */
export function reportFailure(e: unknown) {
  if (typeof window === "undefined") return;
  if (isOldVersionError(e)) return noteNewVersion();
  if (failureKind(e, navigator.onLine)) void checkSystem();
}
