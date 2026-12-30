/** Which customers were already reminded today, kept on this phone so returning from the SMS app continues the list. */
const KEY = "shop.bulk-reminders";
export function loadReminded(day: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day?: string; ids?: string[] } | null;
    return v?.day === day && Array.isArray(v.ids) ? v.ids : [];
  } catch { return []; }
}
export function saveReminded(day: string, ids: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify({ day, ids })); } catch { /* storage is full or blocked */ }
}
/** The next customer to remind: has a phone and was not reminded yet, largest balance first. */
export function reminderQueue<T extends { customer: { id: string; phone: string | null; archived: boolean }; balance: number; overdue: boolean }>(rows: T[], done: string[]) {
  const overdue = rows.filter((r) => r.overdue && r.balance > 0 && !r.customer.archived).sort((a, b) => b.balance - a.balance);
  const withPhone = overdue.filter((r) => r.customer.phone);
  return { all: withPhone, noPhone: overdue.filter((r) => !r.customer.phone), left: withPhone.filter((r) => !done.includes(r.customer.id)) };
}
