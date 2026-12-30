import { itemsRevenue, roundTo, type ItemLike } from "./finance";
import { addDays } from "./format";

export type SmsMethod = "telebirr" | "bank";
export type ParsedSms = { method: SmsMethod; direction: "in" | "out" | null; amount: number | null; reference: string; sender: string; date: string | null; accountTail: string };

const AMOUNT = String.raw`(?:(?:ETB|Br\.?|Birr|ብር)\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:ETB|Birr|Br\b|ብር))`;
const IN = /\b(received|credited|deposited)\b|ተቀብለዋል|ገቢ\s*(?:ተደርጓል|ሆኗል)|ደርሶዎታል/i;
const OUT = /\b(transferred|debited|paid|withdrawn|sent)\b|ከፍለዋል|አስተላልፈዋል|ልከዋል|ወጪ\s*(?:ተደርጓል|ሆኗል)/i;

const iso = (y: number, m: number, d: number) => {
  const x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
};

function smsDate(text: string) {
  const a = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (a) return iso(Number(a[1]), Number(a[2]), Number(a[3]));
  // Ethiopian banks and Telebirr write the day first.
  const b = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/.exec(text);
  return b ? iso(Number(b[3]), Number(b[2]), Number(b[1])) : null;
}

function smsReference(text: string) {
  const named = /(?:transaction\s*(?:number|no|id)|trans(?:action)?\s*ref(?:erence)?|ref(?:erence)?\s*(?:number|no)?|txn\s*(?:id|no)|የ?ግብይት\s*ቁጥር(?:ዎ)?|receipt\s*no)[\s.:#]*(?:is|ነው|፡|:)?\s*([A-Z0-9]{6,40})\b/gi;
  for (const m of text.matchAll(named)) if (/\d/.test(m[1] ?? "")) return m[1]!.toUpperCase();
  const link = /[?&/](?:id=|receipt\/)([A-Z0-9]{6,40})/i.exec(text);
  if (link?.[1]) return link[1].toUpperCase();
  return /\bFT\d{5}[A-Z0-9]{5}\b/i.exec(text)?.[0].toUpperCase() ?? "";
}

/** Reads a Telebirr or bank payment message. Anything unclear stays empty for the user to fill in, never guessed. */
export function parsePaymentSms(raw: string): ParsedSms {
  const text = raw.replace(/\s+/g, " ").trim();
  const inAt = text.search(IN), outAt = text.search(OUT);
  const direction = inAt < 0 && outAt < 0 ? null : outAt < 0 || (inAt >= 0 && inAt < outAt) ? "in" : "out";
  // The balance also looks like an amount, so it is cut away before reading the sum.
  const body = text.replace(new RegExp(String.raw`(?:balance|ቀሪ\s*ሂሳብ\S*|ሂሳብዎ)[^.]{0,40}?${AMOUNT}`, "gi"), " ");
  const found = [...body.matchAll(new RegExp(AMOUNT, "gi"))].map((m) => Number((m[1] ?? m[2] ?? "").replace(/,/g, ""))).filter((n) => n > 0);
  const sender = /\bfrom\s+(.+?)(?=\s*\(|\s*,|\s+on\s+\d|\s+at\s+\d|\s+with\b|\s+to\s+your\b|\.\s|\.?$)/i.exec(text)?.[1] ?? /ከ\s*([\u1200-\u137F]+(?:\s[\u1200-\u137F]+){0,2})\s*\(/.exec(text)?.[1] ?? "";
  return {
    method: /tele\s?birr|ቴሌ\s?ብር|e-money|ethio\s?telecom/i.test(text) ? "telebirr" : "bank",
    direction,
    amount: found.length ? roundTo(found[0]!, 2) : null,
    reference: smsReference(text),
    sender: /\b(account|bank)\b/i.test(sender) ? "" : sender.trim().slice(0, 120),
    date: smsDate(text),
    accountTail: /\b\d{0,4}\*{2,}(\d{3,4})\b/.exec(text.replace(/\([^)]*\)/g, " "))?.[1] ?? "",
  };
}

export type SmsCandidate = { kind: "sale" | "payment"; id: string; date: string; amount: number; customer: string | null; daysApart: number };
type SaleRow = { id: string; sale_date: string; payment_method: string; sale_items: ItemLike[]; customers?: { name: string } | null };
type PaymentRow = { id: string; paid_on: string; method: string; amount: number | string; customer_id: string };

export const SMS_DAYS = 3;
export const smsWindow = (date: string) => ({ from: addDays(date, -SMS_DAYS), to: addDays(date, SMS_DAYS) });
const apart = (a: string, b: string) => Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));

/** Recorded sales and customer payments with exactly this amount and type, within three days, closest first. Records already confirmed are left out. */
export function matchSms(
  sms: { method: SmsMethod; amount: number; date: string },
  sales: SaleRow[],
  payments: PaymentRow[],
  customerName: (id: string) => string | null,
  used: { sale_id: string | null; debt_payment_id: string | null }[],
): SmsCandidate[] {
  const taken = new Set(used.flatMap((u) => [u.sale_id, u.debt_payment_id]));
  const amount = roundTo(sms.amount, 2);
  const rows: SmsCandidate[] = [
    ...sales.filter((s) => s.payment_method === sms.method).map((s) => ({ kind: "sale" as const, id: s.id, date: s.sale_date, amount: itemsRevenue(s.sale_items), customer: s.customers?.name ?? null, daysApart: apart(s.sale_date, sms.date) })),
    ...payments.filter((p) => p.method === sms.method).map((p) => ({ kind: "payment" as const, id: p.id, date: p.paid_on, amount: roundTo(Number(p.amount), 2), customer: customerName(p.customer_id), daysApart: apart(p.paid_on, sms.date) })),
  ];
  return rows.filter((r) => r.amount === amount && r.daysApart <= SMS_DAYS && !taken.has(r.id)).sort((a, b) => a.daysApart - b.daysApart || a.id.localeCompare(b.id));
}
