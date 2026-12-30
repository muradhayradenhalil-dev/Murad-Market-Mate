import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { phoneStore } from "./phone-store";

/** The lists needed to sell, take a payment or note an expense while the service is away. */
const KEPT = [["customers"], ["sales", "credit"], ["debt_payments", "all"], ["payment_allocations"], ["money_accounts"], ["shop_profile"], ["products", "overview"], ["products", "catalog"]].map((k) => JSON.stringify(k));
export const isKept = (key: QueryKey) => KEPT.includes(JSON.stringify(key));

type Saved = { data: unknown; at: number };
const store = phoneStore<Saved>("murad-offline-lists", "lists");
let user = "";
let stop: (() => void) | null = null;

/** Puts the kept lists back before the first page shows, then keeps them up to date as they load. */
export async function startOfflineLists(qc: QueryClient, userId: string) {
  if (user === userId || typeof indexedDB === "undefined") return;
  user = userId;
  stop?.();
  await Promise.all(KEPT.map(async (k) => {
    try {
      const saved = await store.get(`${userId}:${k}`);
      if (saved && qc.getQueryData(JSON.parse(k)) === undefined) qc.setQueryData(JSON.parse(k), saved.data, { updatedAt: saved.at });
    } catch { /* A phone that blocks storage still works while online. */ }
  }));
  stop = qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success" || !isKept(e.query.queryKey)) return;
    void store.put({ data: e.query.state.data, at: e.query.state.dataUpdatedAt }, `${user}:${JSON.stringify(e.query.queryKey)}`).catch(() => undefined);
  });
}

/** Signing out removes the lists. Entries still waiting to be saved are kept elsewhere and stay. */
export async function clearOfflineLists() {
  stop?.();
  stop = null;
  user = "";
  await store.clear().catch(() => undefined);
}
