import { beforeEach, describe, expect, it, vi } from "vitest";

const db = new Map<string, unknown>();
vi.mock("@/lib/phone-store", () => ({ phoneStore: () => ({ put: async (v: { id: string }) => { db.set(v.id, structuredClone(v)); }, all: async () => [...db.values()], remove: async (id: string) => { db.delete(id); }, get: async () => undefined, clear: async () => db.clear() }) }));
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), auth: { getSession: async () => ({ data: { session: { user: { id: "u" } } } }) } } }));
vi.mock("@/lib/alerts.functions", () => ({ notifyPayment: async () => ({ sent: 0 }) }));
let trouble: string | null = null;
vi.mock("@/lib/system-status", () => ({ getTrouble: () => trouble, reportFailure: () => undefined }));

import { creditOutlook } from "@/lib/credit-notes";
import { explainReason } from "@/lib/errors";
import { failureKind } from "@/lib/failure";
import { isRenewal, outageStatus } from "@/lib/keep-signed-in";
import { needsFix, submitEntry, syncWaiting, waitingEntries, type Entry } from "@/lib/outbox";
import { pickFromCatalog, type Product } from "@/lib/shop-data";

const sale = (id: string, createdAt: string): Entry => ({ kind: "sale", id, userId: "u", createdAt, input: { sale_date: "2026-12-28", payment_method: "cash", customer_id: null, note: null, items: [{ item_name: id, quantity: 1, unit_price: 10, unit_cost: 5 }] } });
const pay = (id: string, createdAt: string): Entry => ({ kind: "payment", id, userId: "u", createdAt, input: { customer_id: "c", amount: 5, method: "cash", paid_on: "2026-12-28", note: null, account_id: null, allocations: [] } });
const down = { data: null, error: { message: "Payment Required", code: "" }, status: 402 };

beforeEach(() => { db.clear(); rpc.mockReset(); trouble = null; });

describe("entries kept on the phone", () => {
  it("keeps a sale and a payment when credits run out, then saves both in order with their first time", async () => {
    rpc.mockResolvedValue(down);
    expect(await submitEntry(pay("b", "2026-12-28T09:00:00.000Z"))).toEqual({ status: "waiting" });
    expect(await submitEntry(sale("a", "2026-12-28T08:00:00.000Z"))).toEqual({ status: "waiting" });
    expect((await waitingEntries("u")).map((e) => e.id)).toEqual(["a", "b"]);
    expect(await waitingEntries("someone-else")).toEqual([]);
    rpc.mockReset().mockResolvedValue({ data: "id", error: null, status: 200 });
    expect(await syncWaiting("u")).toEqual({ saved: 2, photosFailed: 0 });
    expect(rpc.mock.calls.map((c) => [c[1].p_request_id, c[1].p_made_at])).toEqual([["a", "2026-12-28T08:00:00.000Z"], ["b", "2026-12-28T09:00:00.000Z"]]);
    expect(db.size).toBe(0);
  });
  it("stops at the first fault and leaves everything in place", async () => {
    trouble = "offline";
    await submitEntry(sale("a", "1")); await submitEntry(sale("b", "2"));
    expect(rpc).not.toHaveBeenCalled();
    trouble = null; rpc.mockResolvedValue(down);
    expect((await syncWaiting("u")).saved).toBe(0);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect((await waitingEntries("u")).some(needsFix)).toBe(false);
    expect(db.size).toBe(2);
  });
  it("keeps a refused entry with its reason, saves the others, and never retries it by itself", async () => {
    trouble = "server";
    await submitEntry(sale("bad", "1")); await submitEntry(sale("good", "2"));
    trouble = null;
    rpc.mockImplementation(async (_: string, a: { p_request_id: string }) => a.p_request_id === "bad" ? { data: null, error: { message: "Credit limit exceeded: 402 Br remaining", code: "P0001" }, status: 400 } : { data: "id", error: null, status: 200 });
    expect((await syncWaiting("u")).saved).toBe(1);
    const [left] = await waitingEntries("u");
    expect(left && needsFix(left)).toBe(true);
    expect(explainReason(left?.error ?? "", (k) => k)).toBe("limitExceeded 402");
    rpc.mockClear(); await syncWaiting("u"); expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "id", error: null, status: 200 });
    expect(await submitEntry(left!, true)).toMatchObject({ status: "saved" });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_request_id: "bad", p_made_at: "1" });
    expect(db.size).toBe(0);
  });
  it("a refused new entry stays in its form, not in the waiting line", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Invalid sale item", code: "P0001" }, status: 400 });
    await expect(submitEntry(sale("a", "1"))).rejects.toMatchObject({ message: "Invalid sale item" });
    expect(db.size).toBe(0);
  });
  it("marks a paper sale as a late entry", async () => {
    rpc.mockResolvedValue({ data: "id", error: null, status: 200 });
    const e = sale("a", "1"); if (e.kind === "sale") e.input.late_entry = true;
    await submitEntry(e);
    expect(rpc).toHaveBeenCalledWith("save_entry", expect.objectContaining({ p_late: true }));
  });
});

describe("why saving stopped", () => {
  it("names the cause from what the service answered", () => {
    expect(failureKind(new TypeError("Failed to fetch"), false)).toBe("offline");
    expect(failureKind({ message: "", code: "", status: 402 })).toBe("credits");
    expect(failureKind({ message: "Project paused", code: "", status: 540 })).toBe("paused");
    expect(failureKind({ message: "Could not query the database for the schema cache. Retrying.", code: "PGRST002", status: 503 })).toBe("updating");
    expect(failureKind({ message: "x", code: "", status: 429 })).toBe("busy");
    expect(failureKind({ message: "JWT expired", code: "PGRST303", status: 401 })).toBe("signin");
    expect(failureKind({ message: "TypeError: Failed to fetch", code: "", status: 0 })).toBe("server");
    expect(failureKind({ message: "Bad gateway", code: "", status: 502 })).toBe("server");
  });
  it("never mistakes a refused record for a fault", () => {
    for (const e of [{ message: "Credit limit exceeded: 503 Br remaining", code: "P0001", status: 400 }, { message: "permission denied", code: "42501", status: 403 }, { message: "This day is closed. The owner can reopen it.", code: "P0001" }]) expect(failureKind(e)).toBeNull();
  });
});

it("an outage never signs the shop out, a real refusal does", () => {
  expect([402, 429, 500, 503, 540].every(outageStatus)).toBe(true);
  expect([200, 400, 401, 403].some(outageStatus)).toBe(false);
  expect(isRenewal("https://x/auth/v1/token?grant_type=refresh_token")).toBe(true);
  expect(isRenewal("https://x/auth/v1/user")).toBe(true);
  expect(isRenewal("https://x/auth/v1/token?grant_type=password")).toBe(false);
});

describe("credit warning", () => {
  const now = Date.parse("2026-12-30T12:00:00Z"), at = (d: number) => new Date(now - d * 86_400_000).toISOString();
  it("warns days ahead from how fast the noted credits fall, and starts over after a top-up", () => {
    expect(creditOutlook([{ credits: 100, read_at: at(0) }, { credits: 200, read_at: at(5) }], now)).toMatchObject({ left: 100, daysLeft: 5, low: true });
    expect(creditOutlook([{ credits: 190, read_at: at(0) }, { credits: 200, read_at: at(5) }], now)).toMatchObject({ daysLeft: 95, low: false });
    expect(creditOutlook([{ credits: 200, read_at: at(0) }, { credits: 5, read_at: at(1) }], now)).toMatchObject({ daysLeft: null, low: false });
    expect(creditOutlook([{ credits: 44.67, read_at: at(0) }], now)).toMatchObject({ left: 44, low: true });
    expect(creditOutlook([{ credits: 300, read_at: at(15) }], now)).toMatchObject({ stale: true });
    expect(creditOutlook([], now)).toBeNull();
  });
});

it("the kept product list searches by name, barcode and category", () => {
  const p = (name: string, category: string | null, barcode: string | null = null) => ({ id: name, name, category, barcode }) as Product;
  const list = [p("ላይፍቦይ", "soap", "123"), p("Water 2L", null), p("Water 1L", "drinks")];
  expect(pickFromCatalog(list, 0, "water", null).total).toBe(2);
  expect(pickFromCatalog(list, 0, "123", null).rows.map((x) => x.name)).toEqual(["ላይፍቦይ"]);
  expect(pickFromCatalog(list, 0, "", "").rows.map((x) => x.name)).toEqual(["Water 2L"]);
  expect(pickFromCatalog(Array.from({ length: 60 }, (_, i) => p(`x${i}`, null)), 1, "", null)).toMatchObject({ total: 60, rows: { length: 10 } });
});
