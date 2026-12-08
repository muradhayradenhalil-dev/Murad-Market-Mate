import { describe, expect, it } from "vitest";
import { recurringReminders } from "@/lib/recurring-reminders";

const base = { name: "Tax", amount: 89, next_on: "2026-12-08", end_on: null, enabled: true, authorized: true, last_status: "pending" };
describe("authorized recurring payment reminders", () => {
  it("excludes unauthorized rules", () => {
    expect(recurringReminders([{ ...base, authorized: false }], "2026-12-08")).toEqual([]);
  });
  it("excludes paused rules", () => {
    expect(recurringReminders([{ ...base, enabled: false }], "2026-12-08")).toEqual([]);
  });
  it("includes overdue dates and the three-day window using the rule schedule", () => {
    const items = recurringReminders([base, { ...base, next_on: "2026-12-07" }, { ...base, next_on: "2026-12-11" }, { ...base, next_on: "2026-12-12" }], "2026-12-08");
    expect(items.map((r) => [r.next, r.status, r.amount])).toEqual([["2026-12-08", "today", 89], ["2026-12-07", "overdue", 89], ["2026-12-11", "soon", 89]]);
  });
  it("excludes completed rules and dates after the end date", () => {
    expect(recurringReminders([{ ...base, last_status: "finished" }, { ...base, end_on: "2026-12-07" }], "2026-12-08")).toEqual([]);
  });
});