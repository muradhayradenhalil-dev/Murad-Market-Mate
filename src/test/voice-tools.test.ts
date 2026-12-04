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
