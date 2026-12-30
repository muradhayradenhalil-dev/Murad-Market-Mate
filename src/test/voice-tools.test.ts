import { FULL_ACCESS } from "@/lib/voice-access";
import { describe, expect, it, vi } from "vitest";
import { createShopTools } from "@/lib/voice-tools.server";

function fakeDb() {
  const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: { id: "exp-1" }, error: null }) }) }));
  return { db: { from: () => ({ insert }) } as never, insert };
}

const expense = { amount: 500, category: "rent", description: null, method: "cash" };

describe("voice assistant actions", () => {
  it("does not save until the operation is confirmed, and saves only once", async () => {
    const { db, insert } = fakeDb();
    const tools = createShopTools(db, () => {}, FULL_ACCESS);
    const proposed = (await tools.run("propose_expense", expense)) as { operation_id: string };
    expect(insert).not.toHaveBeenCalled();
    const first = (await tools.run("confirm_operation", { operation_id: proposed.operation_id })) as { status: string };
    const again = (await tools.run("confirm_operation", { operation_id: proposed.operation_id })) as { status: string };
    expect(first.status).toBe("succeeded");
    expect(again.status).toBe("succeeded");
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("a changed request replaces the unconfirmed one so the old one can't be saved", async () => {
    const { db, insert } = fakeDb();
    const tools = createShopTools(db, () => {}, FULL_ACCESS);
    const old = (await tools.run("propose_expense", expense)) as { operation_id: string };
    await tools.run("propose_expense", { ...expense, amount: 600 });
    const res = (await tools.run("confirm_operation", { operation_id: old.operation_id })) as { status: string };
    expect(res.status).toBe("cancelled");
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("voice product lookup", () => {
  it("returns the catalog when a spoken name has no exact match, so Amharic names can be matched", async () => {
    const catalog = [{ id: "p1", name: "Sugar" }];
    const chain = (data: unknown) => {
      const c: Record<string, unknown> = {};
      c["select"] = () => c; c["or"] = () => c; c["order"] = () => c; c["not"] = () => c;
      c["limit"] = async () => ({ data, error: null });
      return c;
    };
    let call = 0;
    const db = { from: () => chain(call++ < 2 ? [] : catalog) } as never;
    const res = (await createShopTools(db, () => {}, FULL_ACCESS).run("find_products", { query: "ስኳር" })) as { catalog: unknown };
    expect(res.catalog).toEqual(catalog);
  });
});

import { vocabularyText } from "@/lib/voice-tools.server";
describe("vocabularyText", () => {
  it("lists real product and customer names, deduped", () => {
    const t = vocabularyText(["ሰንሲልክ", "ሰንሲልክ", "ፓፓያ"], ["ዘኪ ሱቅ"]);
    expect(t).toContain("ሰንሲልክ, ፓፓያ");
    expect(t.match(/ሰንሲልክ/g)?.length).toBe(1);
    expect(t).toContain("ዘኪ ሱቅ");
  });
  it("stays within the size budget", () => {
    const many = Array.from({ length: 2000 }, (_, i) => `product ${i}`);
    expect(vocabularyText(many, many, 2000).length).toBeLessThan(2400);
  });
  it("is empty when the shop has no names", () => {
    expect(vocabularyText([], [])).toBe("");
  });
});

import { unitPriceFromLineTotal } from "@/lib/finance";
import { matchAliases } from "@/lib/voice-tools.server";
import { parseAliases } from "@/lib/shop-data";
describe("spoken product aliases", () => {
  const products = [{ id: "s", name: "ሱካረ", aliases: ["ሱካር", "Sugar"] }, { id: "b", name: "ዳቦ", aliases: [] }];
  it("finds ሱካረ when the owner says its alias ሱካር or sugar", () => {
    expect(matchAliases(products, "ሱካር").map((p) => p.id)).toEqual(["s"]);
    expect(matchAliases(products, "sugar").map((p) => p.id)).toEqual(["s"]);
    expect(matchAliases(products, "ቡና")).toEqual([]);
  });
  it("splits typed aliases on commas and ፣ and drops repeats", () => {
    expect(parseAliases("ሱካር, sugar፣ ሱካር ,")).toEqual(["ሱካር", "sugar"]);
  });
  it("tells the voice model each alias next to the product name", () => {
    expect(vocabularyText(["ሱካረ (said as: ሱካር / Sugar)"], [])).toContain("ሱካረ (said as: ሱካር / Sugar)");
  });
});
describe("voice sale math", () => {
  function productDb(payment_methods = ["cash", "telebirr", "bank", "credit"]) {
    const product = { id: "p1", name: "እርጎ", unit: "piece", unit_price: 95, unit_cost: 80, stock: 10 };
    const c: Record<string, unknown> = {};
    c["select"] = () => c;
    c["in"] = async () => ({ data: [product], error: null });
    c["maybeSingle"] = async () => ({ data: { payment_methods }, error: null });
    return { from: () => c } as never;
  }
  it("refuses a payment method the owner switched off", async () => {
    const res = (await createShopTools(productDb(["cash"]), () => {}, FULL_ACCESS).run("propose_sale", { items: [{ product_id: "p1", quantity: 1, unit_price: null, line_total: null, amount_birr: null, units_per_bulk: 1 }], payment_method: "telebirr", customer_id: null })) as { error?: string };
    expect(res.error).toContain("switched off");
  });
  it("uses the owner's total for a line: two for 190 Br is 95 each and 190 total", async () => {
    const res = (await createShopTools(productDb(), () => {}, FULL_ACCESS).run("propose_sale", {
      items: [{ product_id: "p1", quantity: 2, unit_price: null, line_total: 190 }], payment_method: "cash", customer_id: null,
    })) as { summary: { total: number; items: { unit_price: number; line_total: number }[] } };
    expect(res.summary.items[0]).toMatchObject({ unit_price: 95, line_total: 190 });
    expect(res.summary.total).toBe(190);
  });
  it("multiplies quantity by a spoken unit price", async () => {
    const res = (await createShopTools(productDb(), () => {}, FULL_ACCESS).run("propose_sale", {
      items: [{ product_id: "p1", quantity: 3, unit_price: 15, line_total: null }], payment_method: "cash", customer_id: null,
    })) as { summary: { total: number } };
    expect(res.summary.total).toBe(45);
  });
  it("warns before confirming when a sale asks for more than is in stock (12 of 10)", async () => {
    const over = (await createShopTools(productDb(), () => {}, FULL_ACCESS).run("propose_sale", {
      items: [{ product_id: "p1", quantity: 12, unit_price: null, line_total: null }], payment_method: "cash", customer_id: null,
    })) as { stock_warning?: { in_stock: number; requested: number }[] };
    expect(over.stock_warning).toEqual([{ product: "እርጎ", in_stock: 10, requested: 12 }]);
    const ok = (await createShopTools(productDb(), () => {}, FULL_ACCESS).run("propose_sale", {
      items: [{ product_id: "p1", quantity: 10, unit_price: null, line_total: null }], payment_method: "cash", customer_id: null,
    })) as { stock_warning?: unknown };
    expect(ok.stock_warning).toBeUndefined();
  });
  it("rounds a split line price to the cent", () => {
    expect(unitPriceFromLineTotal(100, 3)).toBe(33.33);
  });
});

describe("voice stock intake math", () => {
  it("turns a batch cost into a per-unit cost: 10 kg for 900 Br is 90 per kg", async () => {
    const c: Record<string, unknown> = {};
    c["select"] = () => c; c["eq"] = () => c;
    c["maybeSingle"] = async () => ({ data: { id: "p1", name: "ስኳር" }, error: null });
    const res = (await createShopTools({ from: () => c } as never, () => {}, FULL_ACCESS).run("propose_stock_in", {
      product_id: "p1", quantity: 10, unit_cost: null, total_cost: 900,
    })) as { summary: { unit_cost: number } };
    expect(res.summary.unit_cost).toBe(90);
  });
});

describe("voice price question", () => {
  it("3 kg at 120 Br quotes 360 Br and saves nothing", async () => {
    const c: Record<string, unknown> = {};
    c["select"] = () => c; c["eq"] = () => c;
    c["maybeSingle"] = async () => ({ data: { id: "p1", name: "ስኳር", unit: "kg", unit_price: 120 }, error: null });
    const res = (await createShopTools({ from: () => c } as never, () => {}, FULL_ACCESS).run("quote_price", { product_id: "p1", quantity: 3 })) as { total_birr: number; recorded: boolean };
    expect(res.total_birr).toBe(360);
    expect(res.recorded).toBe(false);
  });
});

describe("voice amount-based sale and new stock product", () => {
  it("prepares six bottles from 120 Birr at 240 per dozen without saving", async () => {
    const product = { id: "p", name: "Water", unit: "piece", unit_price: 25, unit_cost: 10, stock: 30 };
    const db = { from: () => ({ select: () => ({ in: async () => ({ data: [product], error: null }), maybeSingle: async () => ({ data: null, error: null }) }) }) } as never;
    const result = await createShopTools(db, () => {}, FULL_ACCESS).run("propose_sale", { items: [{ product_id: "p", quantity: null, unit_price: 240, line_total: null, amount_birr: 120, units_per_bulk: 12 }], payment_method: "cash", customer_id: null }) as { summary: { total: number; items: { quantity: number }[] } };
    expect(result.summary.total).toBe(120);
    expect(result.summary.items[0]?.quantity).toBe(6);
  });
  it("new products save atomically only after confirmation and never twice", async () => {
    const rpc = vi.fn(async () => ({ data: "new-product-id", error: null }));
    const tools = createShopTools({ rpc } as never, () => {}, FULL_ACCESS);
    const proposal = await tools.run("propose_new_product", { product_name: "Coffee", unit: "kg", unit_cost: 100, unit_price: 150, quantity: 5 }) as { operation_id: string };
    expect(rpc).not.toHaveBeenCalled();
    const result = await tools.run("confirm_operation", { operation_id: proposal.operation_id }) as { status: string };
    expect(result.status).toBe("succeeded");
    await tools.run("confirm_operation", { operation_id: proposal.operation_id });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("create_stock_product", { p_name: "Coffee", p_unit: "kg", p_unit_cost: 100, p_unit_price: 150, p_quantity: 5 });
  });
  it("cancelling a new product leaves stock untouched", async () => {
    const rpc = vi.fn();
    const tools = createShopTools({ rpc } as never, () => {}, FULL_ACCESS);
    const proposal = await tools.run("propose_new_product", { product_name: "Tea", unit: "piece", unit_cost: 5, unit_price: 10, quantity: 10 }) as { operation_id: string };
    await tools.run("cancel_operation", { operation_id: proposal.operation_id });
    await tools.run("confirm_operation", { operation_id: proposal.operation_id });
    expect(rpc).not.toHaveBeenCalled();
  });
});
