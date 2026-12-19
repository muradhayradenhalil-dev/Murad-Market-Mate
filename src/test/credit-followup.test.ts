import { describe, expect, it } from "vitest";
import { customerBalances, customerDebtItems, customerReliability, isSunday, promiseStatus, promisesToFollow, weeklyCreditSummary } from "@/lib/finance";

const sale = (id: string, date: string, total: number, customer = "c") => ({ id, customer_id: customer, sale_date: date, created_at: date, payment_method: "credit", sale_items: [{ id: `${id}-i`, created_at: date, item_name: "ዕቃ", quantity: 1, unit_price: total, unit_cost: 0 }] });
const pay = (id: string, date: string, amount: number, customer = "c") => ({ id, customer_id: customer, amount, paid_on: date, created_at: date });
const today = "2026-12-20"; // a Sunday

describe("reliability tags", () => {
  it("Reliable: pays quickly and owes nothing old", () => {
    const r = customerReliability("c", [sale("a", "2026-10-01", 500), sale("b", "2026-12-10", 200)], [pay("p", "2026-10-08", 500)], today);
    expect(r).toMatchObject({ tag: "reliable", manual: false, onTimeShare: 1 });
  });
  it("Regular: on time most of the time, or no payments yet", () => {
    const mostly = customerReliability("c", [sale("a", "2026-08-01", 300), sale("b", "2026-10-01", 700)], [pay("p", "2026-09-20", 300), pay("q", "2026-10-10", 700)], today);
    expect(mostly.tag).toBe("regular");
    expect(mostly.onTimeShare).toBeCloseTo(0.7);
    expect(customerReliability("c", [sale("a", "2026-12-15", 100)], [], today).tag).toBe("regular");
    expect(customerReliability("c", [], [], today).tag).toBe("regular");
  });
  it("Slow: often late, or something unpaid for over 60 days", () => {
    expect(customerReliability("c", [sale("a", "2026-06-01", 1000)], [pay("p", "2026-09-01", 1000)], today).tag).toBe("slow");
    expect(customerReliability("c", [sale("a", "2026-10-01", 1000)], [], today)).toMatchObject({ tag: "slow", oldestOpenDays: 80 });
  });
  it("a tag set by hand wins over the automatic one", () => {
    const r = customerReliability("c", [sale("a", "2026-10-01", 1000)], [], today, "reliable");
    expect(r).toMatchObject({ tag: "reliable", auto: "slow", manual: true });
  });
});

describe("crossing off chosen items", () => {
  const sales = [sale("a", "2026-11-01", 1000), sale("b", "2026-11-10", 2000), sale("c3", "2026-11-20", 3000)];
  it("marks the chosen item paid and leaves older items open", () => {
    const items = customerDebtItems("c", sales, [pay("p", "2026-12-01", 2000)], {}, [{ payment_id: "p", sale_item_id: "b-i", amount: 2000 }]);
    expect(items.map((i) => [i.itemId, i.status, i.remaining])).toEqual([["a-i", "unpaid", 1000], ["b-i", "paid", 0], ["c3-i", "unpaid", 3000]]);
  });
  it("a 3,000 Br payment can be split: part on a chosen item, the rest on the oldest items", () => {
    const items = customerDebtItems("c", sales, [pay("p", "2026-12-01", 3000)], {}, [{ payment_id: "p", sale_item_id: "c3-i", amount: 1500 }]);
    expect(items.map((i) => [i.status, i.paid, i.remaining])).toEqual([["paid", 1000, 0], ["partial", 500, 1500], ["partial", 1500, 1500]]);
    const total = items.reduce((s, i) => s + i.remaining, 0);
    expect(total).toBe(customerBalances(["c"], sales, [pay("p", "2026-12-01", 3000)])["c"]?.balance);
  });
  it("without chosen items the oldest are settled first, and a deleted payment's choices no longer count", () => {
    expect(customerDebtItems("c", sales, [pay("p", "2026-12-01", 1500)]).map((i) => i.remaining)).toEqual([0, 1500, 3000]);
    expect(customerDebtItems("c", sales, [], {}, [{ payment_id: "gone", sale_item_id: "b-i", amount: 2000 }]).map((i) => i.remaining)).toEqual([1000, 2000, 3000]);
  });
});

describe("payment promises", () => {
  const promise = { id: "pr", customer_id: "c", amount: 5000, promised_on: "2026-12-18", made_on: "2026-12-10" };
  it("is upcoming, then due on its date", () => {
    expect(promiseStatus(promise, [], "2026-12-15").status).toBe("upcoming");
    expect(promiseStatus(promise, [pay("p", "2026-12-12", 1000)], "2026-12-18")).toEqual({ status: "dueToday", paid: 1000 });
  });
  it("is kept when enough is paid by the date; earlier payments do not count", () => {
    expect(promiseStatus(promise, [pay("old", "2026-12-01", 9000), pay("p", "2026-12-17", 5000)], today).status).toBe("kept");
    expect(promiseStatus(promise, [pay("old", "2026-12-01", 9000)], today).status).toBe("missed");
  });
  it("is missed once the date passes without the amount, until it is paid late", () => {
    expect(promiseStatus(promise, [pay("p", "2026-12-17", 2000)], today)).toEqual({ status: "missed", paid: 2000 });
    expect(promiseStatus(promise, [pay("p", "2026-12-19", 5000)], today).status).toBe("keptLate");
    const follow = promisesToFollow([promise, { ...promise, id: "t", promised_on: today }], [], today);
    expect(follow.missed.map((r) => r.promise.id)).toEqual(["pr"]);
    expect(follow.dueToday.map((r) => r.promise.id)).toEqual(["t"]);
  });
});

describe("weekly credit summary", () => {
  it("covers the seven days ending today: collected, who paid, who is overdue", () => {
    const customers = [{ id: "c", name: "አበበ" }, { id: "d", name: "ሲቲና", credit_due_on: "2026-12-19" }, { id: "e", name: "ሃለዊያ" }];
    const sales = [sale("a", "2026-10-01", 1000), sale("b", "2026-12-15", 400, "d"), sale("x", "2026-12-16", 300, "e")];
    const pays = [pay("p1", "2026-12-14", 200), pay("p2", "2026-12-20", 100), pay("p3", "2026-12-13", 999), pay("p4", "2026-12-18", 300, "e")];
    const w = weeklyCreditSummary(customers, sales, pays, today);
    expect(w).toMatchObject({ from: "2026-12-14", to: today, collected: 600 });
    expect(w.payers).toEqual([{ id: "c", name: "አበበ", amount: 300 }, { id: "e", name: "ሃለዊያ", amount: 300 }]);
    expect(w.overdue.map((o) => o.id)).toEqual(["d"]);
  });
  it("knows Sunday", () => {
    expect(isSunday("2026-12-20")).toBe(true);
    expect(isSunday("2026-12-19")).toBe(false);
  });
});
