import { pushConfigured, workerQuery } from "./push-config";

/** Opens the published app without internet. Never runs in previews, frames or development, and ?sw=off removes it. */
const FILE = "/sw.js";
function refused() {
  const host = window.location.hostname.toLowerCase();
  const under = (d: string) => host === d || host.endsWith(`.${d}`);
  const label = host.split(".")[0] ?? "";
  const lovableHost = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"].some((d) => host.endsWith(d));
  return !import.meta.env.PROD
    || window.top !== window.self
    || (lovableHost && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label)))
    || ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"].some(under)
    || new URLSearchParams(window.location.search).get("sw") === "off";
}

/** One worker per address: on the published app the offline worker also carries the phone alerts (vite.config.ts imports them into it). */
export const workerFile = () => (refused() ? "/firebase-messaging-sw.js" : FILE);

export async function startAppWorker() {
  if (!("serviceWorker" in navigator)) return;
  // The alerts part refuses to start without its settings, which would stop the whole worker.
  if (!pushConfigured) return;
  try {
    if (refused()) {
      for (const r of await navigator.serviceWorker.getRegistrations()) if (new URL((r.active ?? r.waiting ?? r.installing)?.scriptURL ?? "/", location.origin).pathname === FILE) await r.unregister();
      return;
    }
    const reg = await navigator.serviceWorker.register(`${FILE}?${workerQuery}`, { scope: "/" });
    await navigator.serviceWorker.ready;
    const pages = await caches.open(`workbox-runtime-${reg.scope}`);
    // The pages a shop opens first; the worker otherwise knows only pages loaded after it started.
    for (const path of new Set([location.pathname, "/", "/dashboard", "/sales", "/credit", "/expenses", "/more"])) if (!(await pages.match(path))) await pages.add(path).catch(() => undefined);
  } catch { /* Without it the app still works; only opening it with no internet does not. */ }
}
