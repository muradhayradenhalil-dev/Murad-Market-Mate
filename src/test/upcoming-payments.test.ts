import { describe, expect, it } from "vitest";
import { upcomingPayments } from "@/lib/finance";

const today = "2026-12-04";
describe("upcoming payment reminders", () => {
  it("monthly rent paid Nov 4 is due today; rent paid Nov 20 is not shown yet", () => {
    const r = upcomingPayments(
      [
        { id: "r1", name: "Rent", amount: 3000, frequency: "monthly", last_recorded_on: "2026-11-04", account_id: "a" },
        { id: "r2", name: "Shop 2", amount: 2000, frequency: "monthly", last_recorded_on: "2026-11-20", account_id: null },
      ],
      [], [], today,
    );
    expect(r).toEqual([{ kind: "fixed", id: "r1", name: "Rent", amount: 3000, next: today, status: "today", accountId: "a" }]);
  });
  it("tax due in 3 days is 'soon'; one never recorded is due today", () => {
    const r = upcomingPayments(
      [
        { id: "t", name: "Tax", amount: 500, frequency: "weekly", last_recorded_on: "2026-11-30", account_id: null },
        { id: "n", name: "New", amount: 1, frequency: "monthly", last_recorded_on: null, account_id: null },
      ],
      [], [], today,
    );
    expect(r.map((x) => [x.id, x.status, x.next])).toEqual([["n", "today", today], ["t", "soon", "2026-12-07"]]);
  });
  it("daily Equb missed yesterday's contribution is overdue and reuses the last wallet", () => {
    const r = upcomingPayments([], [{ id: "g", name: "Daily Equb", contribution: 200, frequency: "daily", start_date: "2026-11-01" }],
      [{ group_id: "g", kind: "contribution", entry_date: "2026-12-02", account_id: "w" }, { group_id: "g", kind: "payout", entry_date: "2026-12-03" }], today);
    expect(r[0]).toMatchObject({ kind: "equb", next: "2026-12-03", status: "overdue", accountId: "w", amount: 200 });
  });
  it("Equb with no contribution yet is due on its start date", () => {
    const r = upcomingPayments([], [{ id: "g", name: "E", contribution: 500, frequency: "weekly", start_date: "2026-12-10" }], [], today);
    expect(r).toEqual([]);
  });
});
