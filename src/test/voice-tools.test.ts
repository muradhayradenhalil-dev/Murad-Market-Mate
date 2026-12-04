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
    const tools = createShopTools(db, () => {});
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
    const tools = createShopTools(db, () => {});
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
      c["select"] = () => c; c["or"] = () => c; c["order"] = () => c;
      c["limit"] = async () => ({ data, error: null });
      return c;
    };
    let call = 0;
    const db = { from: () => chain(call++ === 0 ? [] : catalog) } as never;
    const res = (await createShopTools(db, () => {}).run("find_products", { query: "ስኳር" })) as { catalog: unknown };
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
