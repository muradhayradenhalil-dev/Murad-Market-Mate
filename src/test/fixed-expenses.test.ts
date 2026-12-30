import { coveredDays, fixedCosts, spreadExpenses, summarize } from "@/lib/finance";
import { describe, expect, it } from "vitest";
import { fixedExpenseDue } from "@/lib/finance";

describe("fixed expense due dates", () => {
  it("never recorded is due today", () => {
    expect(fixedExpenseDue(null, "monthly", "2026-12-04")).toEqual({ next: "2026-12-04", due: true });
  });
  it("monthly rent paid Nov 4 is due Dec 4, not Dec 3", () => {
    expect(fixedExpenseDue("2026-11-04", "monthly", "2026-12-04").due).toBe(true);
    expect(fixedExpenseDue("2026-11-04", "monthly", "2026-12-03").due).toBe(false);
  });
  it("daily and weekly step one day / seven days", () => {
    expect(fixedExpenseDue("2026-12-03", "daily", "2026-12-04").next).toBe("2026-12-04");
    expect(fixedExpenseDue("2026-12-01", "weekly", "2026-12-04")).toEqual({ next: "2026-12-08", due: false });
  });
});

describe("rent and tax: due and paid", () => {
  const rule = (x: object = {}) => ({ kind: "expense", name: "Rent", category: "rent", amount: 667, frequency: "daily", every_n: 1, next_on: "2026-12-31", end_on: null, enabled: true, authorized: true, last_status: "recorded", ...x });
  const paid = (d: string, category = "rent") => ({ category, amount: 667, expense_date: d });
  const today = "2026-12-30";
  it("shows what was paid and the next date when nothing is due", () => {
    expect(fixedCosts([rule()], [paid("2026-12-29"), paid("2026-12-30"), paid("2026-12-30", "tax")], today)[0]).toMatchObject({ paid: 1334, paidTimes: 2, lastPaid: "2026-12-30", due: null, next: "2026-12-31", stopped: null });
  });
  it("counts every date that came without being recorded", () => {
    expect(fixedCosts([rule({ next_on: "2026-12-28", last_status: "blocked" })], [], today)[0]?.due).toEqual({ since: "2026-12-28", times: 3, amount: 2001 });
    expect(fixedCosts([rule({ next_on: "2026-10-31", frequency: "monthly", amount: 100 })], [], today)[0]?.due).toEqual({ since: "2026-10-31", times: 2, amount: 200 });
  });
  it("says when automatic recording stopped", () => {
    expect(fixedCosts([rule({ next_on: "2026-12-27", end_on: "2026-12-26", enabled: false, last_status: "finished" })], [paid("2026-12-26")], today)[0]).toMatchObject({ due: null, stopped: { on: "2026-12-26" }, lastPaid: "2026-12-26" });
    expect(fixedCosts([rule({ authorized: false })], [], today)[0]?.stopped).toEqual({ on: null });
  });
});

describe("monthly costs spread across their days", () => {
  const rent = { category: "rent", amount: 20000, expense_date: "2027-01-17", spread_days: coveredDays("2027-01-17", "monthly") };
  const day = (d: string) => spreadExpenses([rent], d, d)[0]?.amount;
  it("a day carries only its part of the month's rent", () => {
    expect(rent.spread_days).toBe(31);
    expect(day("2027-01-17")).toBe(645.16);
    expect(day("2027-01-16")).toBeUndefined();
    expect(day("2027-02-17")).toBeUndefined();
    expect(summarize([], spreadExpenses([rent], "2027-01-20", "2027-01-20"), []).netProfit).toBeGreaterThan(-650);
  });
  it("the parts add up to exactly what was paid", () => {
    let sum = 0;
    for (let i = 0; i < 31; i++) sum += Math.round(day(new Date(Date.UTC(2027, 0, 17 + i)).toISOString().slice(0, 10))! * 100);
    expect(sum).toBe(2000000);
    expect(spreadExpenses([rent], "2027-01-01", "2027-02-28")[0]?.amount).toBe(20000);
  });
  it("an ordinary expense counts whole on its own day", () => {
    const e = { amount: 89, expense_date: "2026-12-30", spread_days: 1 };
    expect(spreadExpenses([e], "2026-12-30", "2026-12-30")[0]?.amount).toBe(89);
    expect(spreadExpenses([e], "2026-12-31", "2026-12-31")).toEqual([]);
  });
  it("counts yearly dates and lengths", () => {
    expect(coveredDays("2027-01-01", "yearly")).toBe(365);
    expect(fixedCosts([{ kind: "expense", name: "T", category: "tax", amount: 10, frequency: "yearly", every_n: 1, next_on: "2026-12-01", end_on: null, enabled: true, authorized: true, last_status: "pending" }], [], "2026-12-30")[0]?.due).toEqual({ since: "2026-12-01", times: 1, amount: 10 });
  });
});
