import type { Lang } from "./i18n";

export type ReceiptDetails = {
  title: string;
  lang: Lang;
  storeName: string;
  logoUrl?: string | null | undefined;
  contact: string[];
  lines: string[];
  rows: { label: string; value: string }[];
  footer: string;
};

/** Opens from a user click and prints only after all receipt assets load. */
export function printBrowserReceipt(receipt: ReceiptDetails, target?: Window | null): boolean {
  const w = target === undefined ? window.open("", "_blank", "width=420,height=680") : target;
  if (!w) return false;
  const esc = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  w.document.write(`<!doctype html><html lang="${receipt.lang}"><head><meta charset="utf-8"><title>${esc(receipt.title)}</title><style>
    body{font-family:Arial,sans-serif;max-width:72mm;margin:0 auto;padding:12px;font-size:12px;overflow-wrap:anywhere}
    h1{font-size:18px;margin:6px 0}h2{font-size:14px}header,footer{text-align:center}img{max-width:64px;max-height:64px}
    table{width:100%;border-collapse:collapse}td{padding:7px 0;border-bottom:1px dashed currentColor;vertical-align:top}td:last-child{text-align:right;white-space:nowrap;padding-left:8px}
    @page{margin:8mm}footer{margin-top:16px;white-space:pre-line}
  </style></head><body><header>${receipt.logoUrl ? `<img src="${esc(receipt.logoUrl)}" alt="">` : ""}<h1>${esc(receipt.storeName)}</h1>${receipt.contact.map((line) => `<div>${esc(line)}</div>`).join("")}</header>
  <h2>${esc(receipt.title)}</h2>${receipt.lines.map((line) => `<p>${esc(line)}</p>`).join("")}
  <table>${receipt.rows.map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.value)}</td></tr>`).join("")}</table><footer>${esc(receipt.footer)}</footer></body></html>`);
  w.document.close();
  // document.write may replace an already-loaded blank document, so do not
  // depend on its window load event firing a second time.
  w.setTimeout(async () => {
    await w.document.fonts.ready;
    await Promise.all(Array.from(w.document.images).map((image) => image.decode().catch(() => undefined)));
    if (w.closed) return;
    w.focus();
    w.print();
  }, 100);
  return true;
}