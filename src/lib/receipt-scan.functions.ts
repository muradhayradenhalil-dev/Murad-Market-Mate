import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveReceiptDate, type ReceiptDateRead } from "@/lib/ethiopian-date";

export type ScannedLine = { name: string; packs: number | null; units_per_pack: number | null; quantity: number; unit: string; line_total: number | null; unit_cost: number | null };
export type ScanResult = { supplier: string | null; date: string | null; date_uncertain: boolean; date_text: string | null; lines: ScannedLine[]; error?: string };
type RawDate = { text: string | null } & ReceiptDateRead;
const dateSchema = {
  type: ["object", "null"], additionalProperties: false, required: ["text", "calendar", "year", "month", "day", "confident"],
  properties: {
    text: { type: ["string", "null"], description: "The date exactly as written" },
    calendar: { type: "string", enum: ["ethiopian", "gregorian", "unknown"] },
    year: { type: ["number", "null"], description: "Year as written (e.g. 19 or 2019)" },
    month: { type: ["number", "null"], description: "Month number in that calendar (Ethiopian 1–13)" },
    day: { type: ["number", "null"] },
    confident: { type: "boolean", description: "false if any digit or the calendar is a guess" },
  },
} as const;

const line = {
  type: "object", additionalProperties: false,
  required: ["name", "packs", "units_per_pack", "quantity", "unit", "line_total", "unit_cost"],
  properties: {
    name: { type: "string" },
    packs: { type: ["number", "null"], description: "Cartons/packs/sacks bought, if the line is per pack" },
    units_per_pack: { type: ["number", "null"], description: "Single units inside one pack, if printed or obvious" },
    quantity: { type: "number", description: "Total single units = packs × units_per_pack when both known, else the printed quantity" },
    unit: { type: "string", description: "piece, kg, g or liter" },
    line_total: { type: ["number", "null"] },
    unit_cost: { type: ["number", "null"], description: "Price of one single unit exactly as printed, or null" },
  },
} as const;

export const scanReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ image: z.string().startsWith("data:image/").max(8_000_000) }).parse(d))
  .handler(async ({ data, context }): Promise<ScanResult> => {
    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const { data: products } = await context.supabase.from("products").select("name").order("name").limit(400);
      const names = (products ?? []).map((p) => p.name).filter(Boolean).join("; ");
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions:
          "Read this shop purchase receipt or invoice (Amharic or English, Ethiopian Birr). List every purchased item line. " +
          "Copy numbers exactly as printed; do not invent prices or add tax. When a line is a carton/pack/sack/dozen, set packs and units_per_pack (dozen = 12) and quantity = total single units. " +
          "Receipts are often handwritten in Amharic as `name quantity — line total` in one or two columns; the last number on a line is the line total, not a unit price. " +
          "Skip lines that are crossed out; when a number is struck through and rewritten, use the rewritten number. " +
          "Write names in the script used on the receipt; use a name from the shop list only when the handwriting clearly spells that same product; otherwise copy what is written. Never write placeholders like [unreadable]: give your best reading of the letters. " +
          "Use null for numbers not readable. For the date, copy the digits as written and do not convert calendars: Ethiopian shops usually write Ethiopian-calendar dates (day-month-year, year around 2010–2025 or short like 019, month up to 13, Amharic month names like መስከረም=1 … ጳጉሜ=13); Gregorian years are around 2017–2030. Set confident=false when unsure.",
        input: [{ role: "user", content: [{ type: "input_text", text: `Shop products: ${names || "(none yet)"}\n\nExtract the receipt as JSON.` }, { type: "input_image", image_url: data.image, detail: "high" }] }],
        text: { format: { type: "json_schema", name: "receipt", strict: true, schema: {
          type: "object", additionalProperties: false, required: ["supplier", "date", "lines"],
          properties: { supplier: { type: ["string", "null"] }, date: dateSchema, lines: { type: "array", items: line } },
        } } },
      });
      let text = "";
      for await (const event of stream) if (event.type === "response.output_text.delta") text += event.delta;
      const parsed = JSON.parse(text) as { supplier: string | null; date: RawDate | null; lines: ScannedLine[] };
      const d = resolveReceiptDate(parsed.date);
      return { supplier: parsed.supplier, date: d.date, date_uncertain: d.uncertain, date_text: parsed.date?.text ?? null, lines: parsed.lines.filter((l) => l.name && l.quantity > 0) };
    } catch (e) {
      console.error("receipt scan failed", e instanceof GatewayError ? { code: e.code, ids: e.ids } : e);
      return { supplier: null, date: null, date_uncertain: true, date_text: null, lines: [], error: "scan_failed" };
    }
  });
