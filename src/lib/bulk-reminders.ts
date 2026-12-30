/** Who was already reminded or unticked today, kept on this phone so returning from the SMS app continues the list. */
const KEY = "shop.bulk-reminders";
export type RemindedToday = { ids: string[]; off: string[] };
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
export function loadReminded(day: string): RemindedToday {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day?: string; ids?: unknown; off?: unknown } | null;
    return v?.day === day ? { ids: list(v.ids), off: list(v.off) } : { ids: [], off: [] };
  } catch { return { ids: [], off: [] }; }
}
export function saveReminded(day: string, v: RemindedToday) {
  try { localStorage.setItem(KEY, JSON.stringify({ day, ...v })); } catch { /* storage is full or blocked */ }
}
/** Overdue customers to remind, largest balance first; one with a promised date still ahead is left alone until then. */
export function reminderQueue<T extends { customer: { id: string; phone: string | null; archived: boolean }; balance: number; overdue: boolean; paused: boolean }>(rows: T[], done: string[]) {
  const overdue = rows.filter((r) => r.overdue && r.balance > 0 && !r.customer.archived).sort((a, b) => b.balance - a.balance);
  const active = overdue.filter((r) => !r.paused);
  const withPhone = active.filter((r) => r.customer.phone);
  return { all: withPhone, noPhone: active.filter((r) => !r.customer.phone), paused: overdue.filter((r) => r.paused), left: withPhone.filter((r) => !done.includes(r.customer.id)) };
}
