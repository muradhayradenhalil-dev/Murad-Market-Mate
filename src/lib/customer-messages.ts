import { withCurrency } from "./format";
// Polite Amharic customer messages built from the owner's editable templates.
export const SMS_LIMIT = 120;
export const DEFAULT_THRESHOLD = 1000;
/** "our shop": used until the owner enters a name in Amharic letters. */
export const DEFAULT_SHOP_NAME = "ሱቃችን";
export const PLACEHOLDERS = { name: "{ስም}", balance: "{ቀሪ}", shop: "{ሱቅ}" } as const;
export const TITLES = { ato: "አቶ", weyzero: "ወይዘሮ" } as const;
export type CustomerTitle = keyof typeof TITLES;
export type Channel = "telegram" | "whatsapp" | "sms";

export const DEFAULT_SMS_TEMPLATE =
  "ሰላም {ስም}፣ እንዴት ነዎት? በ{ሱቅ} ያለዎት ቀሪ ሂሳብ {ቀሪ} ብር ነው። በተመቸዎት ጊዜ ቢያስተካክሉልን ደስ ይለናል። እናመሰግናለን!";
export const DEFAULT_CHAT_TEMPLATE =
  "ሰላም {ስም}፣ እንዴት ነዎት? ደህና እንደሆኑ ተስፋ እናደርጋለን። በ{ሱቅ} ያለዎት ቀሪ ሂሳብ {ቀሪ} ብር ነው። ሙሉ የሂሳብ መግለጫዎ ከዚህ መልእክት ጋር ተያይዟል። በተመቸዎት ጊዜ ቢያስተካክሉልን ደስ ይለናል። ስለ ደንበኝነትዎ ከልብ እናመሰግናለን!";
// Shorter polite forms, tried in order when a long name would push the SMS past the limit.
const SHORTER_SMS = [
  "ሰላም {ስም}፣ እንዴት ነዎት? በ{ሱቅ} ቀሪ ሂሳብዎ {ቀሪ} ብር ነው። በተመቸዎት ጊዜ ቢያስተካክሉልን። እናመሰግናለን!",
  "ሰላም {ስም}፣ በ{ሱቅ} ቀሪ ሂሳብዎ {ቀሪ} ብር ነው። እናመሰግናለን!",
];

/** The shortest polite wording: fits one paid SMS for most names. */
export const ONE_PART_SMS_TEMPLATE = SHORTER_SMS[1]!;

/** How many paid SMS a text costs. Amharic is sent as Unicode: 70 characters in one, 67 in each when split. */
export function smsParts(text: string) {
  // eslint-disable-next-line no-control-regex
  const unicode = /[^\x00-\x7F]/.test(text);
  const [one, many] = unicode ? [70, 67] : [160, 153];
  const parts = text.length <= one ? 1 : Math.ceil(text.length / many);
  return { parts, one, left: one - text.length };
}

export const hasLatin = (s: string) => /[A-Za-z]/.test(s);

/** The shop's name for Amharic messages and receipts: the message name, else the store name when it is in Amharic letters. */
export function messageShopName(p?: { message_shop_name?: string | null; store_name?: string | null } | null) {
  return [p?.message_shop_name, p?.store_name].map((n) => n?.trim() ?? "").find((n) => n && !hasLatin(n)) ?? DEFAULT_SHOP_NAME;
}

/** 15450 → "15,450"; cents are shown only when there are any. */
export function messageAmount(balance: number) {
  const whole = Math.abs(balance - Math.round(balance)) < 0.005;
  return balance.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

/** "አቶ አበበ". A name written in Latin letters is left out so messages stay Amharic only. */
export function messageName(name: string, title?: string | null) {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean || hasLatin(clean)) return "";
  const t = title === "ato" || title === "weyzero" ? TITLES[title] : "";
  return t ? `${t} ${clean}` : clean;
}

export type MessageVars = {
  name: string;
  title?: string | null;
  balance: number;
  shop?: string | null;
};

function fill(wording: string, name: string, v: MessageVars) {
  const template = withCurrency(wording, "am");
  const shop = v.shop && v.shop.trim() && !hasLatin(v.shop) ? v.shop.trim() : DEFAULT_SHOP_NAME;
  const withName = name
    ? template.replaceAll(PLACEHOLDERS.name, name)
    : template.replace(/\s*\{ስም\}/g, "");
  return withName
    .replaceAll(PLACEHOLDERS.balance, messageAmount(v.balance))
    .replaceAll(PLACEHOLDERS.shop, shop)
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** WhatsApp has its own wording; until it is written, the Telegram text is used. */
export function whatsappTemplate(p?: { whatsapp_template?: string | null; chat_template?: string | null } | null) {
  return p?.whatsapp_template?.trim() || p?.chat_template?.trim() || DEFAULT_CHAT_TEMPLATE;
}

/** Telegram / WhatsApp text that goes with the PDF statement. */
export function chatMessage(template: string | null | undefined, v: MessageVars) {
  return fill(template?.trim() || DEFAULT_CHAT_TEMPLATE, messageName(v.name, v.title), v);
}

/**
 * The SMS: Amharic only and always under 120 characters, so it never costs more than two SMS.
 * When the owner's wording does not fit this customer, shorter polite wording is used instead.
 */
export function smsMessage(template: string | null | undefined, v: MessageVars) {
  const own = template?.trim() && !hasLatin(template) ? template.trim() : DEFAULT_SMS_TEMPLATE;
  const full = messageName(v.name, v.title);
  const first = messageName(v.name.trim().split(/\s+/)[0] ?? "", v.title);
  const tries = [
    fill(own, full, v),
    ...SHORTER_SMS.flatMap((t) => [fill(t, full, v), fill(t, first, v)]),
    fill(SHORTER_SMS[1] ?? "", "", v),
  ];
  const text =
    tries.find((t) => t.length < SMS_LIMIT) ??
    (tries[tries.length - 1] ?? "").slice(0, SMS_LIMIT - 1);
  return { text, shortened: text !== tries[0] };
}

/** Small balances get the short SMS; balances above the threshold get the PDF over Telegram. */
export function defaultChannel(
  balance: number,
  threshold: number | string | null | undefined,
): Channel {
  const limit =
    threshold == null || threshold === "" || !Number.isFinite(Number(threshold))
      ? DEFAULT_THRESHOLD
      : Number(threshold);
  return balance > limit ? "telegram" : "sms";
}

export type TemplateIssue = "latin" | "noBalance" | "tooLong";
const SAMPLE: MessageVars = { name: "አበበ", title: "ato", balance: 15450 };
export const sampleVars = (shop?: string | null): MessageVars => ({
  ...SAMPLE,
  shop: shop ?? null,
});

/** What is wrong with a template the owner typed, checked against a sample customer. */
export function templateIssues(
  kind: "sms" | "chat",
  template: string,
  shop?: string | null,
): TemplateIssue[] {
  const text = template.trim();
  if (!text) return [];
  const out: TemplateIssue[] = [];
  if (kind === "sms" && hasLatin(text)) out.push("latin");
  if (!text.includes(PLACEHOLDERS.balance)) out.push("noBalance");
  if (
    kind === "sms" &&
    fill(text, messageName(SAMPLE.name, SAMPLE.title), sampleVars(shop)).length >= SMS_LIMIT
  )
    out.push("tooLong");
  return out;
}
