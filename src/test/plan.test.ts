import { describe, expect, it } from "vitest";
import { planState, type MyPlan } from "@/lib/plan";

const p = (x: Partial<MyPlan>): MyPlan => ({ is_admin: false, trial_ends: "2027-01-30", paid_until: null, waiting: 0, ...x });

describe("app plan reminder", () => {
  it("stays quiet during the free days and reminds when they are nearly over", () => {
    expect(planState(p({}), "2027-01-10")).toMatchObject({ kind: "trial", active: true, remind: false });
    expect(planState(p({}), "2027-01-25").remind).toBe(true);
    expect(planState(p({}), "2027-01-30")).toMatchObject({ active: false, remind: true });
  });
  it("uses the paid date once a payment is approved", () => {
    const paid = p({ paid_until: "2027-02-28" });
    expect(planState(paid, "2027-02-10")).toMatchObject({ kind: "paid", ends: "2027-02-28", active: true, remind: false });
    expect(planState(paid, "2027-03-01")).toMatchObject({ active: false, remind: true });
  });
  it("never reminds the app owner or a shop whose payment is waiting", () => {
    expect(planState(p({ is_admin: true }), "2028-01-01").remind).toBe(false);
    expect(planState(p({ waiting: 1 }), "2028-01-01").remind).toBe(false);
  });
});
