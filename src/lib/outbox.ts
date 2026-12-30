import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { notifyPayment } from "./alerts.functions";
import { failureKind, failureText, withStatus, withTimeout } from "./failure";
import { attachProof } from "./payment-proof";
import { phoneStore } from "./phone-store";
import { createSale, type NewSaleItem } from "./shop-data";
import { getTrouble, reportFailure } from "./system-status";

export type SaleInput = Parameters<typeof createSale>[0] & { items: NewSaleItem[]; new_customer?: { id: string; name: string } | null; late_entry?: boolean };
export type PaymentInput = { customer_id: string; amount: number; method: string; paid_on: string; note: string | null; account_id: string | null; allocations: { item_id: string; amount: number }[] };
export type ExpenseInput = { expense_date: string; category: string; description: string | null; amount: number; method: string; account_id: string | null; spread_days?: number; fixed_expense_id?: string };
type Base = { id: string; userId: string; createdAt: string; /** Name to recognise the entry by, such as the customer. */ label?: string; error?: string; photo?: File };
export type Entry = Base & ({ kind: "sale"; input: SaleInput } | { kind: "payment"; input: PaymentInput } | { kind: "expense"; input: ExpenseInput });
export type SaleEntry = Extract<Entry, { kind: "sale" }>;
export type Outcome = { status: "saved"; id: string; photoOk: boolean } | { status: "waiting" };

// The first version kept sales only, in the same place and without a kind.
const store = phoneStore<Entry>("murad-pending-sales", "sales", "id");
const CHANGED = "outbox-changed";
const changed = () => window.dispatchEvent(new Event(CHANGED));
export function onOutboxChange(cb: () => void) {
  window.addEventListener(CHANGED, cb);
  return () => window.removeEventListener(CHANGED, cb);
}

/** Entries being saved at this moment; they are neither shown as waiting nor sent twice. */
const active = new Set<string>();

export const inOrder = <T extends { createdAt: string; id: string }>(rows: T[]) => [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
export async function waitingEntries(userId: string) {
  const rows = (await store.all()).map((e) => {
    if (e.kind) return e;
    const { error: _old, ...first } = e as Entry;
    return { ...first, kind: "sale" } as Entry;
  });
  return inOrder(rows.filter((e) => e.userId === userId && !active.has(e.id)));
}
export async function removeEntry(id: string) { await store.remove(id); changed(); }

export const entryDate = (e: Entry) => (e.kind === "sale" ? e.input.sale_date : e.kind === "payment" ? e.input.paid_on : e.input.expense_date);

/** Refused for good; only the person can fix it. A closed day may be reopened by the owner, so that one is tried again by itself. */
export const needsFix = (e: Pick<Entry, "error">) => !!e.error && !/day is closed/i.test(e.error);

async function saveEntry(e: Entry, waited: boolean) {
  const { photo: _photo, ...rest } = e;
  const { data, error, status } = await supabase.rpc("save_entry", {
    p_kind: rest.kind, p_request_id: rest.id, p_data: rest.input as unknown as Json,
    ...(waited ? { p_made_at: rest.createdAt } : {}),
    p_late: rest.kind === "sale" && !!rest.input.late_entry,
  });
  if (error) throw withStatus(error, status);
  return data as string;
}

async function send(e: Entry, waited: boolean) {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== e.userId) throw withStatus(new Error("Not signed in"), 401);
  const id = e.kind === "sale" && !waited && !e.input.late_entry && !e.input.new_customer ? await createSale({ ...e.input, request_id: e.id }) : await saveEntry(e, waited);
  // Tells the owner when staff take a payment; a failed alert never affects the saved payment.
  if (e.kind === "payment") void notifyPayment({ data: { paymentId: id } }).catch(() => undefined);
  return id;
}

/** The record is saved by now; a failed photo must not look like a failed record. */
async function sendPhoto(e: Entry, id: string) {
  if (!e.photo || e.kind === "sale") return true;
  try {
    const { data, error } = await supabase.from(e.kind === "payment" ? "debt_payments" : "expenses").select("id, user_id").eq("id", id).single();
    if (error) throw error;
    await attachProof({ ...data, kind: e.kind }, e.photo);
    return true;
  } catch { return false; }
}

/**
 * Saves an entry, or keeps it on this phone when the service is away.
 * It is written to the phone first, so closing the app half way loses nothing;
 * its id makes a second attempt return the first record instead of saving twice.
 * Throws only when the record itself was refused.
 */
export async function submitEntry(entry: Entry, waited = false): Promise<Outcome> {
  const { error: _old, ...clean } = entry;
  const row = clean as Entry;
  active.add(row.id);
  const kept = await store.put(row).then(() => true, () => false);
  try {
    // An edited waiting entry keeps its place in the line and its time.
    if (getTrouble() && kept) return { status: "waiting" };
    const id = await withTimeout(send(row, waited), 20_000);
    const photoOk = await sendPhoto(row, id);
    if (kept) await store.remove(row.id).catch(() => undefined);
    return { status: "saved", id, photoOk };
  } catch (e) {
    const fault = failureKind(e, navigator.onLine);
    if (fault) reportFailure(e);
    if (fault && kept) return { status: "waiting" };
    if (kept) await (waited ? store.put({ ...row, error: failureText(e) || "error" }) : store.remove(row.id));
    throw e;
  } finally {
    active.delete(row.id);
    changed();
  }
}

let syncing: Promise<{ saved: number; photosFailed: number }> | null = null;
/** Saves the waiting entries one by one, oldest first. A fault stops the line; a refused entry stays with its reason. */
export function syncWaiting(userId: string, only?: string) {
  syncing ??= (async () => {
    let saved = 0, photosFailed = 0;
    for (const e of await waitingEntries(userId)) {
      if (only ? e.id !== only : needsFix(e)) continue;
      if (active.has(e.id)) continue;
      active.add(e.id);
      try {
        const id = await withTimeout(send(e, true), 30_000);
        if (!(await sendPhoto(e, id))) photosFailed++;
        await store.remove(e.id);
        saved++;
      } catch (err) {
        if (failureKind(err, navigator.onLine)) { reportFailure(err); break; }
        await store.put({ ...e, error: failureText(err) || "error" });
      } finally { active.delete(e.id); }
    }
    return { saved, photosFailed };
  })().finally(() => { syncing = null; changed(); });
  return syncing;
}
