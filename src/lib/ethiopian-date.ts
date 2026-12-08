// Ethiopian ↔ Gregorian conversion via Julian Day Number (no external library).
const EPOCH = 1723856;

function gregorianFromJdn(jdn: number) {
  const a = jdn + 32044, b = Math.floor((4 * a + 3) / 146097), c = a - Math.floor(146097 * b / 4);
  const d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor(1461 * d / 4), m = Math.floor((5 * e + 2) / 153);
  return { year: 100 * b + d - 4800 + Math.floor(m / 10), month: m + 3 - 12 * Math.floor(m / 10), day: e - Math.floor((153 * m + 2) / 5) + 1 };
}

export function isValidEthiopian(y: number, m: number, d: number) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d) || y < 1 || m < 1 || m > 13 || d < 1) return false;
  return m < 13 ? d <= 30 : d <= (y % 4 === 3 ? 6 : 5);
}

/** Ethiopian (year, month 1–13, day) → Gregorian "YYYY-MM-DD", or null when invalid. */
export function ethiopianToGregorian(y: number, m: number, d: number): string | null {
  if (!isValidEthiopian(y, m, d)) return null;
  const jdn = EPOCH + 365 + 365 * (y - 1) + Math.floor(y / 4) + 30 * m + d - 31;
  const g = gregorianFromJdn(jdn);
  return `${g.year}-${String(g.month).padStart(2, "0")}-${String(g.day).padStart(2, "0")}`;
}

/** Expands short Ethiopian years ("19", "019") to the current Ethiopian century. */
export function expandEthiopianYear(y: number) {
  return y < 1000 ? 2000 + (y % 100) : y;
}

export type ReceiptDateRead = { calendar: "ethiopian" | "gregorian" | "unknown"; year: number | null; month: number | null; day: number | null; confident: boolean };

/** Turns what the scanner read into a Gregorian date for saving, flagging anything to double-check. */
export function resolveReceiptDate(r: ReceiptDateRead | null | undefined): { date: string | null; uncertain: boolean } {
  if (!r || r.year == null || r.month == null || r.day == null) return { date: null, uncertain: true };
  let date: string | null = null;
  if (r.calendar === "ethiopian") date = ethiopianToGregorian(expandEthiopianYear(r.year), r.month, r.day);
  else if (r.calendar === "gregorian") {
    const y = r.year < 100 ? 2000 + r.year : r.year;
    const dt = new Date(Date.UTC(y, r.month - 1, r.day));
    if (dt.getUTCMonth() === r.month - 1 && dt.getUTCDate() === r.day) date = dt.toISOString().slice(0, 10);
  }
  return { date, uncertain: !date || !r.confident || r.calendar === "unknown" };
}
