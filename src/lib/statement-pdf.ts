import { currencyWord } from "./format";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { StatementDoc } from "./customer-statements";

// Customer statement PDF. Amharic is drawn with the embedded Noto Sans Ethiopic files; that
// font has no digits or Latin letters, so those runs use the PDF's built-in Helvetica.
const ETHIOPIC = /[\u1200-\u139f\u2d80-\u2ddf]/;
const HELVETICA_OK = /^[\x20-\x7e\u00d7\u2026]$/;
const INK = rgb(0.13, 0.3, 0.68);
const LINE = rgb(0.78, 0.85, 0.95);
const HEAD = rgb(0.93, 0.96, 1);
const TEXT = rgb(0.1, 0.12, 0.18);
const RED = rgb(0.78, 0.16, 0.12);
const GREEN = rgb(0.1, 0.45, 0.25);
const PAID_BG = rgb(0.93, 0.98, 0.94);

const W = 595.28;
const H = 841.89;
const M = 40;

const METHODS: Record<string, string> = { cash: "ጥሬ ገንዘብ", telebirr: "ቴሌብር", bank: "ባንክ" };
const money = (n: number) =>
  `${n < 0 ? "-" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const day = (iso: string | null) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "-";

type Fonts = { am: PDFFont; amBold: PDFFont; lat: PDFFont; latBold: PDFFont };
type Run = { text: string; font: PDFFont };

function runs(text: string, f: Fonts, bold: boolean): Run[] {
  const out: Run[] = [];
  for (const raw of text.normalize("NFC")) {
    const eth = ETHIOPIC.test(raw);
    const ch = eth || HELVETICA_OK.test(raw) ? raw : raw === "\u2212" ? "-" : "?";
    const font = eth ? (bold ? f.amBold : f.am) : bold ? f.latBold : f.lat;
    const last = out[out.length - 1];
    if (last && last.font === font) last.text += ch;
    else out.push({ text: ch, font });
  }
  return out;
}
const width = (rs: Run[], size: number) =>
  rs.reduce((w, r) => w + r.font.widthOfTextAtSize(r.text, size), 0);

export async function buildStatementPdf(
  doc: StatementDoc,
  fontBytes: { regular: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array },
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${doc.shopName} - ${doc.customerName}`);
  const f: Fonts = {
    am: await pdf.embedFont(fontBytes.regular, { subset: true }),
    amBold: await pdf.embedFont(fontBytes.bold, { subset: true }),
    lat: await pdf.embedFont(StandardFonts.Helvetica),
    latBold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;

  type Opt = {
    size?: number;
    bold?: boolean;
    color?: ReturnType<typeof rgb>;
    align?: "left" | "right";
    max?: number;
  };
  /** Draws text at x (or ending at x when right-aligned), shortened to fit `max` points. */
  const text = (s: string, x: number, yy: number, o: Opt = {}) => {
    const size = o.size ?? 10;
    let rs = runs(s, f, o.bold ?? false);
    if (o.max != null && width(rs, size) > o.max) {
      let cut = [...s];
      while (cut.length > 1 && width(runs(`${cut.join("")}...`, f, o.bold ?? false), size) > o.max)
        cut = cut.slice(0, -1);
      rs = runs(`${cut.join("")}...`, f, o.bold ?? false);
    }
    let cx = o.align === "right" ? x - width(rs, size) : x;
    for (const r of rs) {
      page.drawText(r.text, { x: cx, y: yy, size, font: r.font, color: o.color ?? TEXT });
      cx += r.font.widthOfTextAtSize(r.text, size);
    }
  };
  const rule = (yy: number, color = LINE, thickness = 0.6) =>
    page.drawLine({ start: { x: M, y: yy }, end: { x: W - M, y: yy }, thickness, color });
  const room = (need: number, onNewPage?: () => void) => {
    if (y - need >= M + 24) return;
    page = pdf.addPage([W, H]);
    y = H - M;
    onNewPage?.();
  };

  // Header
  text(doc.shopName, M, y - 18, { size: 22, bold: true, color: INK });
  text("የሂሳብ መግለጫ", M, y - 38, { size: 13, color: INK });
  text(`ቀን፦ ${day(doc.date)}`, W - M, y - 18, { size: 11, align: "right" });
  y -= 50;
  rule(y, INK, 1.5);
  y -= 22;
  text(`ደንበኛ፦ ${doc.customerName}`, M, y, { size: 14, bold: true, max: W - 2 * M - 130 });
  if (doc.phone) text(doc.phone, W - M, y, { size: 11, align: "right" });
  y -= 26;

  // Items
  const ROW = 20;
  const col = { date: M + 6, name: M + 78, qty: M + 330, price: M + 415, total: W - M - 6 };
  const itemsHead = () => {
    page.drawRectangle({ x: M, y: y - ROW, width: W - 2 * M, height: ROW, color: HEAD });
    const o = { size: 9.5, bold: true, color: INK } as const;
    text("ቀን", col.date, y - 14, o);
    text("ዕቃ", col.name, y - 14, o);
    text("ብዛት", col.qty, y - 14, { ...o, align: "right" });
    text("የአንዱ ዋጋ", col.price, y - 14, { ...o, align: "right" });
    text("ድምር", col.total, y - 14, { ...o, align: "right" });
    y -= ROW;
    rule(y, INK, 1);
  };
  itemsHead();
  for (const i of doc.items) {
    room(ROW, itemsHead);
    text(day(i.date), col.date, y - 14, { size: 9.5, color: INK });
    text(i.name, col.name, y - 14, { size: 10.5, max: col.qty - 60 - col.name });
    text(qty(i.quantity), col.qty, y - 14, { align: "right" });
    text(money(i.price), col.price, y - 14, { align: "right" });
    text(money(i.total), col.total, y - 14, { bold: true, align: "right" });
    y -= ROW;
    rule(y);
  }
  if (doc.items.length === 0) {
    text("-", col.name, y - 14);
    y -= ROW;
    rule(y);
  }

  // Payments
  if (doc.payments.length > 0) {
    y -= 18;
    const payHead = () => {
      text("የተቀበልናቸው ክፍያዎች", M, y - 12, { size: 12, bold: true, color: GREEN });
      y -= 20;
      rule(y, GREEN, 1);
    };
    room(ROW * 2 + 20);
    payHead();
    for (const p of doc.payments) {
      room(ROW, payHead);
      page.drawRectangle({ x: M, y: y - ROW, width: W - 2 * M, height: ROW, color: PAID_BG });
      text(day(p.date), col.date, y - 14, { size: 9.5, color: GREEN });
      text(
        `ክፍያ${p.method && METHODS[p.method] ? ` - ${METHODS[p.method]}` : ""}`,
        col.name,
        y - 14,
        { size: 10.5, color: GREEN },
      );
      text(money(p.amount), col.total, y - 14, { bold: true, color: GREEN, align: "right" });
      y -= ROW;
      rule(y);
    }
  }

  // Totals
  const totals: [string, string, Opt][] = [["ጠቅላላ ግዢ", money(doc.purchases), {}]];
  if (doc.correction !== 0) totals.push(["የሂሳብ ማስተካከያ", money(doc.correction), {}]);
  totals.push(["ጠቅላላ የተከፈለ", money(doc.paid), { color: GREEN }]);
  room(totals.length * 20 + 60 + doc.paymentDetails.length * 16 + 70);
  y -= 22;
  const left = W - M - 250;
  for (const [label, value, o] of totals) {
    text(label, left, y, { size: 11 });
    text(`${value} ${currencyWord("am")}`, W - M, y, { size: 11, bold: true, align: "right", ...o });
    y -= 20;
  }
  page.drawLine({
    start: { x: left, y: y + 8 },
    end: { x: W - M, y: y + 8 },
    thickness: 1,
    color: INK,
  });
  y -= 14;
  text("ቀሪ ሂሳብ", left, y, { size: 14, bold: true });
  text(`${money(doc.balance)} ${currencyWord("am")}`, W - M, y, {
    size: 18,
    bold: true,
    align: "right",
    color: doc.balance > 0 ? RED : GREEN,
  });
  y -= 34;

  // Where to pay
  if (doc.paymentDetails.length > 0) {
    text("ክፍያ ለመፈጸም", M, y, { size: 12, bold: true, color: INK });
    y -= 18;
    for (const l of doc.paymentDetails) {
      text(l, M, y, { size: 11, max: W - 2 * M });
      y -= 16;
    }
    y -= 8;
  }
  text("እናመሰግናለን!", M, y, { size: 12, bold: true, color: INK });

  const pages = pdf.getPages();
  pages.forEach((p, k) => {
    page = p;
    text(`${k + 1} / ${pages.length}`, W - M, 24, { size: 8.5, align: "right", color: INK });
  });
  return pdf.save();
}
