export const ALERTS = ["overdue_credit", "low_stock", "payment_received"] as const;
export type AlertKey = (typeof ALERTS)[number];
export type AlertChannel = "push" | "email";
export type AlertState = Record<AlertKey, Record<AlertChannel, boolean>>;

/** Credit alerts on the phone were always on, so they stay on until switched off; everything else starts off. */
const START: AlertState = {
  overdue_credit: { push: true, email: false },
  low_stock: { push: false, email: false },
  payment_received: { push: false, email: false },
};

export function alertState(saved: unknown): AlertState {
  const own = (saved && typeof saved === "object" ? saved : {}) as Record<string, Record<string, unknown> | undefined>;
  return Object.fromEntries(ALERTS.map((a) => [a, {
    push: typeof own[a]?.["push"] === "boolean" ? own[a]["push"] : START[a].push,
    email: typeof own[a]?.["email"] === "boolean" ? own[a]["email"] : START[a].email,
  }])) as AlertState;
}

export function lowStockText(products: { name: string; stock: number | string; unit?: string }[], am: boolean, lines = 5) {
  const n = products.length;
  return {
    title: am ? `${n} እቃዎች እያለቁ ነው` : `${n} product${n === 1 ? " is" : "s are"} running low`,
    body: products.slice(0, lines).map((p) => `${p.name} · ${Number(p.stock)}`).join("\n"),
  };
}

export function paymentText(p: { customer: string; amount: number | string; method: string; by: string | null }, am: boolean) {
  const amount = Number(p.amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const how = am ? { cash: "ጥሬ ገንዘብ", telebirr: "ቴሌብር", bank: "ባንክ" }[p.method] ?? p.method : p.method;
  return { title: am ? "ክፍያ ተቀብለዋል" : "Payment received", body: `${p.customer} · ${amount} · ${how}${p.by ? ` · ${p.by}` : ""}` };
}

/** What a signed-in device may be alerted about: the same areas its person can open in the app. No role means the person was removed. */
export function alertAudience(role: string | undefined, permissions?: { see_credit: boolean; edit_stock: boolean } | null) {
  if (role === "owner") return { credit: true, money: true, stock: true };
  if (role === "manager") return { credit: permissions?.see_credit ?? true, money: true, stock: permissions?.edit_stock ?? true };
  return { credit: false, money: false, stock: false };
}
