import { describe, expect, it } from "vitest";
import { mediaProblem } from "@/lib/device-permissions";
import { canOpen } from "@/lib/roles";
import { SCAN_GAP_MS, scanGate, addScanned, parseScanSession, restockTotal, saleItems, saleTotal, setLine, type ScanProduct } from "@/lib/scan-session";

const sugar: ScanProduct = { id: "p1", name: "Sugar", unit: "kg", unit_price: 120, unit_cost: 100, stock: 10 };
const oil: ScanProduct = { id: "p2", name: "Oil", unit: "liter", unit_price: 500, unit_cost: 450, stock: 4 };

describe("scan list", () => {
  it("scanning the same product again raises its quantity instead of adding a line", () => {
    const lines = addScanned(addScanned(addScanned([], sugar), oil), sugar);
    expect(lines.map((l) => [l.product.name, l.qty])).toEqual([["Sugar", 2], ["Oil", 1]]);
  });
  it("totals a sale at selling prices and a restock at purchase cost", () => {
    const lines = setLine(addScanned(addScanned([], sugar), oil), "p1", { qty: 3 });
    expect(saleTotal(lines)).toBe(860); // 3 × 120 + 1 × 500
    expect(restockTotal(setLine(lines, "p2", { cost: 460 }))).toBe(760); // 3 × 100 + 1 × 460
  });
  it("leaves out lines with no quantity when saving", () => {
    const lines = setLine(addScanned(addScanned([], sugar), oil), "p2", { qty: 0 });
    expect(saleItems(lines)).toEqual([{ item_name: "Sugar", quantity: 1, unit_price: 120, unit_cost: 100, product_id: "p1", unit: "kg" }]);
  });
  it("restores a saved session and starts fresh when it is damaged", () => {
    const saved = JSON.stringify({ mode: "restock", sale: addScanned([], sugar), restock: [] });
    expect(parseScanSession(saved)).toMatchObject({ mode: "restock", sale: [{ qty: 1 }] });
    expect(parseScanSession("{broken")).toEqual({ mode: "sale", sale: [], restock: [] });
    expect(parseScanSession(JSON.stringify({ mode: "x", sale: [{ nope: 1 }] }))).toEqual({ mode: "sale", sale: [], restock: [] });
  });
});

describe("camera and microphone problems", () => {
  it("tells a blocked permission apart from a missing or busy device", () => {
    expect(mediaProblem({ name: "NotAllowedError" })).toBe("denied");
    expect(mediaProblem({ name: "NotFoundError" })).toBe("missing");
    expect(mediaProblem({ name: "NotReadableError" })).toBe("busy");
    expect(mediaProblem(new Error("x"), false)).toBe("unsupported");
    expect(mediaProblem(new Error("x"))).toBe("other");
  });
});

describe("scan page access", () => {
  it("is open to every role", () => {
    for (const r of ["owner", "manager", "cashier", "stock"] as const) expect(canOpen(r, "/scan")).toBe(true);
  });
});

describe("camera reads", () => {
  it("count an item once while it stays in view, and again after it was taken away", () => {
    const isNew = scanGate();
    expect(isNew("A", 0)).toBe(true);
    for (let at = 200; at <= 10_000; at += 200) expect(isNew("A", at)).toBe(false);
    expect(isNew("B", 10_200)).toBe(true);
    expect(isNew("B", 10_200 + SCAN_GAP_MS)).toBe(true);
  });
});
