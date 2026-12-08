type ReminderRule = {
  name: string; amount: number; next_on: string; end_on: string | null;
  enabled: boolean; authorized: boolean; last_status: string;
};

export function recurringReminders<T extends ReminderRule>(rules: T[], today: string): (T & { next: string; status: "overdue" | "today" | "soon" })[] {
  const cutoff = new Date(`${today}T12:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() + 3);
  const until = cutoff.toISOString().slice(0, 10);
  return rules.filter((r) => r.enabled && r.authorized && r.last_status !== "finished" && r.next_on <= until && (!r.end_on || r.next_on <= r.end_on))
    .map((r) => ({ ...r, next: r.next_on, status: r.next_on < today ? "overdue" as const : r.next_on === today ? "today" as const : "soon" as const }));
}