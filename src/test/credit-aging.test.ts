import { describe, expect, it } from "vitest";
import { agingBucket, creditAgingReport, creditLimitLevel, customerBalances, installmentDate, installmentPlan } from "@/lib/finance";
import { creditDeadlineReminders } from "@/lib/customer-statements";
import { whatsappLink } from "@/lib/reminders";

const sale = (id: string, date: string, total: number, customer = "c") => ({ id, customer_id: customer, sale_date: date, created_at: date, payment_method: "credit", sale_items: [{ id: `${id}-i`, created_at: date, item_name: "Item", quantity: 1, unit_price: total, unit_cost: 0 }] });
const pay = (id: string, date: string, amount: number, customer = "c") => ({ id, customer_id: customer, amount, paid_on: date, created_at: date });
const today = "2026-12-18";

describe("credit aging brackets", () => {
  it("puts debts into 0-30, 31-60, 61-90 and 90+ day brackets", () => {
    expect(agingBucket("2026-11-18", today)).toBe("d0_30");
    expect(agingBucket("2026-11-17", today)).toBe("d31_60");
    expect(agingBucket("2026-10-19", today)).toBe("d31_60");
    expect(agingBucket("2026-10-18", today)).toBe("d61_90");
    expect(agingBucket("2026-09-19", today)).toBe("d61_90");
    expect(agingBucket("2026-09-18", today)).toBe("d90_plus");
  });
  it("payments clear the oldest bracket first and paid-up customers disappear", () => {
    const sales = [sale("old", "2026-08-01", 300), sale("mid", "2026-11-01", 200), sale("new", "2026-12-10", 100), sale("x", "2026-12-01", 50, "d")];
    const r = creditAgingReport([{ id: "c", name: "A" }, { id: "d", name: "B" }], sales, [pay("p", "2026-12-12", 350), pay("q", "2026-12-12", 50, "d")], today);
    expect(r.totals).toEqual({ d0_30: 100, d31_60: 150, d61_90: 0, d90_plus: 0 });
    expect(r.customers).toHaveLength(1);
    expect(r.customers[0]).toMatchObject({ id: "c", balance: 250, worst: "d31_60", oldest: "2026-11-01" });
  });
});

describe("credit limit threshold alerts", () => {
  it("warns from 80% of the limit, then reached and over", () => {
    expect(creditLimitLevel(500, null)).toBe("none");
    expect(creditLimitLevel(799, 1000)).toBe("ok");
    expect(creditLimitLevel(800, 1000)).toBe("near");
    expect(creditLimitLevel(1000, 1000)).toBe("reached");
    expect(creditLimitLevel(1000.01, 1000)).toBe("over");
  });
});

describe("installment repayment plans", () => {
  const plan = { installment_amount: 100, installment_frequency: "weekly", installment_start: "2026-12-04" };
  it("splits the balance into dated installments", () => {
    const p = installmentPlan(250, plan, [], today)!;
    expect(p.rows).toEqual([
      { due: "2026-12-04", amount: 100, status: "overdue" },
      { due: "2026-12-11", amount: 100, status: "overdue" },
      { due: "2026-12-18", amount: 50, status: "due" },
    ]);
    expect(p.overdue).toBe(200);
  });
  it("a partial payment shrinks the next installment and the remaining balance", () => {
    const p = installmentPlan(190, plan, [{ amount: 160, paid_on: "2026-12-05" }], today)!;
    expect(p.rows).toEqual([
      { due: "2026-12-11", amount: 40, status: "overdue" },
      { due: "2026-12-18", amount: 100, status: "due" },
      { due: "2026-12-25", amount: 50, status: "upcoming" },
    ]);
  });
  it("monthly plans keep the day and clamp to month end", () => {
    expect(installmentDate("2026-01-31", "monthly", 1)).toBe("2026-02-28");
    expect(installmentDate("2026-01-31", "monthly", 2)).toBe("2026-03-31");
    expect(installmentDate("2026-12-04", "biweekly", 2)).toBe("2027-01-01");
  });
  it("no schedule and no reminder once the balance is zero", () => {
    expect(installmentPlan(0, plan, [], today)).toBeNull();
    const c = [{ id: "c", name: "A", ...plan }];
    const owing = customerBalances(["c"], [sale("s", "2026-12-01", 250)], []);
    expect(creditDeadlineReminders(c, owing, today, [])).toEqual([{ id: "c", name: "A", amount: 250, due: "2026-12-04", status: "overdue", kind: "installment" }]);
    const pays = [pay("p", "2026-12-17", 250)];
    expect(creditDeadlineReminders(c, customerBalances(["c"], [sale("s", "2026-12-01", 250)], pays), today, pays)).toEqual([]);
  });
});

it("WhatsApp link uses the Ethiopian country code for local numbers", () => {
  expect(whatsappLink("0911 22 33 44", "hi")).toBe("https://wa.me/251911223344?text=hi");
  expect(whatsappLink("+251911223344", "hi")).toBe("https://wa.me/251911223344?text=hi");
});
