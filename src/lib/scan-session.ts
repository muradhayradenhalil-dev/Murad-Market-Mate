import { itemsRevenue, roundQuantity } from "./finance";

export type ScanProduct = { id: string; name: string; unit: string; unit_price: number; unit_cost: number; stock: number };
export type ScanLine = { product: ScanProduct; qty: number; cost: number };
export type ScanMode = "sale" | "restock" | "receipt" | "expense";
export type ScanSession = { mode: ScanMode; sale: ScanLine[]; restock: ScanLine[] };

export const emptyScanSession = (mode: ScanMode = "sale"): ScanSession => ({ mode, sale: [], restock: [] });

/** How long a barcode must be out of view before it counts as another item. */
export const SCAN_GAP_MS = 1500;

/** Whether a camera read is a new item. Every sighting renews the wait, so an item held in view counts once, however long. */
export function scanGate() {
  let last = { code: "", at: -Infinity };
  return (code: string, now: number) => {
    const fresh = code !== last.code || now - last.at >= SCAN_GAP_MS;
    last = { code, at: now };
    return fresh;
  };
}

/** A repeated scan of the same product raises its quantity by one instead of adding a second line. */
export function addScanned(lines: ScanLine[], product: ScanProduct): ScanLine[] {
  if (lines.some((l) => l.product.id === product.id)) return lines.map((l) => (l.product.id === product.id ? { ...l, qty: l.qty + 1 } : l));
  return [...lines, { product, qty: 1, cost: Number(product.unit_cost) || 0 }];
}

export function setLine(lines: ScanLine[], productId: string, patch: Partial<Pick<ScanLine, "qty" | "cost">>): ScanLine[] {
  return lines.map((l) => (l.product.id === productId ? { ...l, ...patch } : l));
}

export const validLines = (lines: ScanLine[]) => lines.filter((l) => Number.isFinite(l.qty) && l.qty > 0);

export function saleItems(lines: ScanLine[]) {
  return validLines(lines).map((l) => ({ item_name: l.product.name, quantity: roundQuantity(l.qty), unit_price: Number(l.product.unit_price), unit_cost: Number(l.product.unit_cost), product_id: l.product.id, unit: l.product.unit }));
}
export const saleTotal = (lines: ScanLine[]) => itemsRevenue(saleItems(lines));
export const restockTotal = (lines: ScanLine[]) => Math.round(validLines(lines).reduce((t, l) => t + l.qty * (Number(l.cost) || 0), 0) * 100) / 100;

/** Reads a saved session; anything malformed starts fresh rather than crashing the page. */
export function parseScanSession(raw: string | null): ScanSession {
  try {
    const v = JSON.parse(raw ?? "") as Partial<ScanSession>;
    const ok = (x: unknown): x is ScanLine[] => Array.isArray(x) && x.every((l) => l && typeof l === "object" && typeof (l as ScanLine).product?.id === "string" && typeof (l as ScanLine).qty === "number");
    const mode = v.mode === "sale" || v.mode === "restock" || v.mode === "receipt" || v.mode === "expense" ? v.mode : "sale";
    return { mode, sale: ok(v.sale) ? v.sale : [], restock: ok(v.restock) ? v.restock : [] };
  } catch { return emptyScanSession(); }
}
