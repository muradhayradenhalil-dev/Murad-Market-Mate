import { roundTo } from "./finance";

/** The totals of one day as the database returns them (`day_closing_state`). */
export type DayState = {
  sales: Record<"cash" | "telebirr" | "bank" | "credit", number>;
  payments: Record<"cash" | "telebirr" | "bank", number>;
  in: Record<"sales" | "payments" | "loanRepayments" | "equbPayout" | "other", number>;
  out: Record<"expenses" | "suppliers" | "equbContribution" | "loans" | "other", number>;
  cash_in: number;
  cash_out: number;
  /** Cash left by the last closing, plus the cash of any days since that were not closed. */
  opening: number | null;
  previous: string | null;
  gap: boolean;
};

export const sumOf = (parts: Record<string, number>) => roundTo(Object.values(parts).reduce((s, n) => s + Number(n), 0), 2);

/** Hours the owner can choose for the reminder. */
export const REMINDER_HOURS = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] as const;

export const shopHour = (now = Date.now()) => new Date(now + 3 * 3600_000).getUTCHours();

/** The reminder is due from the chosen hour until midnight, while the day is still open. */
export const closingDue = (hour: number | null | undefined, now: number, closed: boolean) => hour != null && now >= hour && !closed;

/** 6:00 PM, or the Ethiopian clock with the same time next to it. */
export function hourLabel(hour: number, am: boolean) {
  const usual = `${hour % 12 || 12}:00 ${hour < 12 ? "AM" : "PM"}`;
  return am ? `${hour < 18 ? "ከሰዓት" : "ምሽት"} ${(hour - 6) % 12 || 12} ሰዓት (${usual})` : usual;
}

export function closingReminderText(am: boolean) {
  return am
    ? { title: "ቀኑ አልተዘጋም", body: "ካዝናውን ቆጥረው የዛሬን ቀን ይዝጉ።" }
    : { title: "The day is not closed yet", body: "Count the cash drawer and close today." };
}

/** Everyone who closed a day, once each, with the owner as an empty name. */
export function closers(rows: { closed_by: string | null; closed_by_name: string | null }[]) {
  const seen = new Map<string, string>();
  for (const r of rows) if (r.closed_by && !seen.has(r.closed_by)) seen.set(r.closed_by, r.closed_by_name ?? "");
  return [...seen].map(([id, name]) => ({ id, name }));
}
