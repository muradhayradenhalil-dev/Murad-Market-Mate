import type { ProductUnit } from "./shop-data";

/** One product waiting to be checked before it is saved. Numbers stay as typed text until then. */
export type ImportRow = { key: number; name: string; unit: ProductUnit; price: string; cost: string; quantity: string; barcode: string };
type Field = Exclude<keyof ImportRow, "key">;
export const IMPORT_LIMIT = 500;

/** Column order when a list has no heading row. */
const DEFAULT_ORDER: Field[] = ["name", "price", "cost", "quantity", "unit", "barcode"];
// Cost before price and both before unit: "unit cost" and "unit price" are not units.
const HEADINGS: [Field, RegExp][] = [
  ["barcode", /barcode|^code$|ባርኮድ/i],
  ["cost", /cost|buy|purchase|ግዢ|ግዥ/i],
  ["price", /price|sell|retail|ዋጋ|መሸጫ/i],
  ["quantity", /qty|quantity|stock|ብዛት|ክምችት/i],
  ["unit", /^unit|መለኪያ/i],
  ["name", /name|product|item|ስም|ዕቃ|እቃ|ምርት/i],
];
const heading = (cell: string) => HEADINGS.find(([, re]) => re.test(cell.trim()))?.[0];

/** "1,250.50 ብር" → "1250.5"; anything that is not a number → "". */
export function importNumber(cell: string): string {
  const clean = cell.replace(/ብር|birr|br\.?|etb|[\s,]/gi, "");
  return clean !== "" && Number.isFinite(Number(clean)) ? String(Number(clean)) : "";
}

export function importUnit(cell: string): ProductUnit {
  const u = cell.trim().toLowerCase();
  if (/^(kg|kgs|kilo|kilogram|ኪሎ|ኪ\.?ግ)/.test(u)) return "kg";
  if (/^(g|gr|gram|grams|ግራም)$/.test(u)) return "g";
  if (/^(l|lt|liter|litre|liters|litres|ሊትር)$/.test(u)) return "liter";
  return "piece";
}

function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (c === delimiter && !quoted) { out.push(cell); cell = ""; }
    else cell += c;
  }
  return [...out, cell];
}

/** Pasted text or a CSV file as cells: tabs (copied from Excel), semicolons or commas; otherwise "Sugar 110" style lines. */
export function textCells(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const delimiter = ["\t", ";", "፣", ","].find((d) => lines.some((l) => l.includes(d)));
  return lines.map((l) => {
    if (delimiter && l.includes(delimiter)) return splitLine(l, delimiter);
    const m = /^(.*?\S)((?:\s+[\d.]+)+)\s*$/.exec(l.trim());
    return m?.[1] && m[2] ? [m[1], ...m[2].trim().split(/\s+/)] : [l];
  });
}

export function rowsFromCells(cells: string[][]): ImportRow[] {
  const first = cells[0] ?? [];
  const found = first.map(heading);
  const hasHeadings = found.includes("name") && found.filter(Boolean).length >= 2 && !first.some((c) => importNumber(c) !== "");
  const columns: (Field | undefined)[] = hasHeadings ? found : DEFAULT_ORDER;
  return cells
    .slice(hasHeadings ? 1 : 0)
    .map((row, key) => {
      const get = (f: Field) => { const i = columns.indexOf(f); return i < 0 ? "" : (row[i] ?? "").trim(); };
      return { key, name: get("name"), unit: importUnit(get("unit")), price: importNumber(get("price")), cost: importNumber(get("cost")), quantity: importNumber(get("quantity")), barcode: get("barcode") };
    })
    .filter((r) => r.name || r.price);
}

/** Reads an Excel (.xlsx) or CSV/text file. The Excel reader loads only when such a file is chosen. */
export async function readProductFile(file: File): Promise<ImportRow[]> {
  if (!/\.xlsx$/i.test(file.name)) return rowsFromCells(textCells(await file.text()));
  const { readSheet } = await import("read-excel-file/browser");
  const sheet = await readSheet(file);
  return rowsFromCells(sheet.map((row) => row.map((c) => (c == null ? "" : String(c)))));
}

/** What must be fixed before a row can be saved: every product needs a name and a selling price above zero. */
export function importProblem(r: ImportRow): "name" | "price" | "number" | null {
  if (!r.name.trim()) return "name";
  if (!(Number.isFinite(Number(r.price)) && Number(r.price) >= 0.01)) return "price";
  if ([r.cost, r.quantity].some((v) => !Number.isFinite(Number(v)) || Number(v) < 0)) return "number";
  return null;
}
