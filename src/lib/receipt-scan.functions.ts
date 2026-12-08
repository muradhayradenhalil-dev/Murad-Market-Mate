import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ScannedLine = { name: string; packs: number | null; units_per_pack: number | null; quantity: number; unit: string; line_total: number | null; unit_cost: number | null };
export type ScanResult = { supplier: string | null; date: string | null; lines: ScannedLine[]; error?: string };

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
          "Use null for numbers not readable. Dates as YYYY-MM-DD (Gregorian) or null; for an Ethiopian-calendar date return null.",
        input: [{ role: "user", content: [{ type: "input_text", text: `Shop products: ${names || "(none yet)"}\n\nExtract the receipt as JSON.` }, { type: "input_image", image_url: data.image, detail: "high" }] }],
        text: { format: { type: "json_schema", name: "receipt", strict: true, schema: {
          type: "object", additionalProperties: false, required: ["supplier", "date", "lines"],
          properties: { supplier: { type: ["string", "null"] }, date: { type: ["string", "null"] }, lines: { type: "array", items: line } },
        } } },
      });
      let text = "";
      for await (const event of stream) if (event.type === "response.output_text.delta") text += event.delta;
      const parsed = JSON.parse(text) as ScanResult;
      return { supplier: parsed.supplier, date: parsed.date, lines: parsed.lines.filter((l) => l.name && l.quantity > 0) };
    } catch (e) {
      console.error("receipt scan failed", e instanceof GatewayError ? { code: e.code, ids: e.ids } : e);
      return { supplier: null, date: null, lines: [], error: "scan_failed" };
    }
  });
