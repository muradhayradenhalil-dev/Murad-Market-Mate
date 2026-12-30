import { describe, expect, it } from "vitest";
import { collectionList, collectionRows, collectionTotals } from "@/lib/credit-collection";
import { customerReliability, reliabilityReason } from "@/lib/finance";

const today = "2026-12-30";
const cust = (id: string, x: object = {}) => ({ id, name: id, phone: null, archived: false, credit_limit: null, ...x });
const sale = (id: string, customer_id: string, sale_date: string, amount: number) => ({
  id, customer_id, sale_date, payment_method: "credit", created_at: `${sale_date}T08:00:00Z`,
  sale_items: [{ id: `${id}-i`, item_name: "x", quantity: 1, unit_price: amount, unit_cost: 0, created_at: `${sale_date}T08:00:00Z` }],
});
const pay = (id: string, customer_id: string, paid_on: string, amount: number) => ({ id, customer_id, paid_on, amount, created_at: `${paid_on}T09:00:00Z` });
const promise = (id: string, customer_id: string, made_on: string, promised_on: string, amount: number) => ({ id, customer_id, made_on, promised_on, amount });

describe("who to collect from", () => {
  const customers = [
    cust("fresh", { credit_limit: 1000 }), cust("old"), cust("deadline", { credit_due_on: "2026-12-20" }), cust("soon", { credit_due_on: "2027-01-03" }),
    cust("later", { credit_due_on: "2027-01-06" }), cust("clear"), cust("hidden", { archived: true }),
  ];
  const sales = [
    sale("1", "fresh", "2026-12-28", 900), sale("2", "old", "2026-11-20", 100), sale("3", "deadline", "2026-12-10", 300),
    sale("4", "soon", "2026-12-25", 50), sale("5", "later", "2026-12-25", 60), sale("6", "hidden", "2026-01-01", 999),
  ];
  const rows = collectionRows(customers, sales, [], [], [], today);
  const ids = (f: Parameters<typeof collectionList>[1], q = "") => collectionList(rows, f, q, today).map((r) => r.customer.id);

  it("lists overdue first, then by amount owed", () => {
    expect(ids("all")).toEqual(["deadline", "old", "fresh", "later", "soon", "clear"]);
  });
  it("counts days overdue from day 30 or from the agreed date", () => {
    expect(rows.find((r) => r.customer.id === "old")?.overdueDays).toBe(10);
    expect(rows.find((r) => r.customer.id === "deadline")?.overdueDays).toBe(10);
  });
  it("filters: overdue, due this week, near limit, over 30 days, and searches inside the filter", () => {
    expect(ids("overdue")).toEqual(["deadline", "old"]);
    expect(ids("week")).toEqual(["soon"]);
    expect(ids("near")).toEqual(["fresh"]);
    expect(ids("over30")).toEqual(["old"]);
    expect(ids("overdue", "fresh")).toEqual([]);
  });
  it("adds up total owed and overdue without archived customers", () => {
    expect(collectionTotals(rows)).toEqual({ owed: 1410, owing: 5, overdue: 400, overdueCount: 2 });
  });
});

describe("promised date", () => {
  const customers = [cust("a")];
  const sales = [sale("1", "a", "2026-11-01", 500)];
  const row = (promises: ReturnType<typeof promise>[], pays: ReturnType<typeof pay>[] = []) => collectionRows(customers, sales, pays, [], promises, today)[0]!;
  it("pauses reminders until that date, then lets them start again", () => {
    expect(row([promise("p", "a", "2026-12-29", "2027-01-02", 500)])).toMatchObject({ paused: true, dueOn: "2027-01-02", promise: { status: "upcoming" } });
    expect(row([promise("p", "a", "2026-12-20", today, 500)])).toMatchObject({ paused: false, promise: { status: "dueToday" } });
  });
  it("marks a missed promise and follows only the latest one", () => {
    const missed = promise("p", "a", "2026-12-01", "2026-12-10", 500);
    expect(row([missed])).toMatchObject({ paused: false, overdue: true, promise: { status: "missed" } });
    expect(row([missed, promise("q", "a", "2026-12-29", "2027-01-05", 500)])).toMatchObject({ paused: true, promise: { on: "2027-01-05" } });
  });
  it("follows a newer promise even when its date is earlier than the one it replaced", () => {
    const rows = [promise("p", "a", "2026-12-01", "2027-01-20", 500), promise("q", "a", "2026-12-05", "2026-12-10", 500)];
    expect(row(rows)).toMatchObject({ paused: false, overdue: true, promise: { on: "2026-12-10", status: "missed" } });
  });
  it("drops the promise once everything is paid", () => {
    expect(row([promise("p", "a", "2026-12-01", "2026-12-10", 500)], [pay("x", "a", "2026-12-15", 500)])).toMatchObject({ promise: null, overdue: false });
  });
});

describe("the rule behind the label", () => {
  const why = (sales: ReturnType<typeof sale>[], pays: ReturnType<typeof pay>[], manual?: string) => reliabilityReason(customerReliability("a", sales, pays, today, manual));
  const four = ["2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"].map((d, i) => sale(String(i), "a", d, 100));
  it("says how many of the last credits were paid on time", () => {
    const pays = ["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"].map((d, i) => pay(String(i), "a", d, 100));
    expect(why(four, pays)).toEqual({ key: "why_streak", n: 3 });
    expect(why(four.slice(3), pays.slice(3))).toEqual({ key: "why_streak1", n: 1 });
  });
  it("names an old debt, a new customer and the owner's own choice", () => {
    expect(why([sale("1", "a", "2026-10-01", 100)], [])).toEqual({ key: "why_unpaid", n: 90 });
    expect(why([sale("1", "a", "2026-12-20", 100)], [])).toEqual({ key: "why_none", n: 0 });
    expect(why([], [], "reliable").key).toBe("why_manual");
  });
});
