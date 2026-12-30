import { describe, expect, it } from "vitest";
import { accountBrand, accountName } from "@/lib/account-brand";
import { statementAccountLines } from "@/lib/customer-statements";
import { accountDayReport, accountDayTotals, accountTxnSource, closingCheck } from "@/lib/finance";

describe("account daily report", () => {
  const accounts = [{ id: "cbe", opening_balance: 1000 }, { id: "tb", opening_balance: 0 }];
  const txns = [
    { account_id: "cbe", direction: "in", amount: 500, txn_date: "2026-11-25" },
    { account_id: "cbe", direction: "out", amount: 200, txn_date: "2026-11-26" },
    { account_id: "cbe", direction: "in", amount: 50, txn_date: "2026-11-26" },
    { account_id: "cbe", direction: "in", amount: 99, txn_date: "2026-11-27" },
    { account_id: "tb", direction: "in", amount: 300, txn_date: "2026-11-26" },
  ];
  const r = accountDayReport(accounts, txns, "2026-11-26");

  it("opening includes starting balance and earlier movements", () => {
    expect(r["cbe"]?.opening).toBe(1500);
  });
  it("closing is opening plus money in minus money out on the day", () => {
    expect(r["cbe"]?.inflow).toBe(50);
    expect(r["cbe"]?.outflow).toBe(200);
    expect(r["cbe"]?.closing).toBe(1350);
  });
  it("each account is tracked separately; current includes later days", () => {
    expect(r["tb"]?.closing).toBe(300);
    expect(r["cbe"]?.current).toBe(1449);
  });
});

describe("transfers and the closing check", () => {
  const accounts = [{ id: "tb", opening_balance: 1000 }, { id: "cbe", opening_balance: 0 }];
  const t = (account_id: string, direction: string, amount: number, txn_date: string, transfer_id?: string) => ({ account_id, direction, amount, txn_date, transfer_id: transfer_id ?? null });
  const txns = [t("tb", "out", 400, "2026-12-29", "t1"), t("cbe", "in", 400, "2026-12-29", "t1"), t("cbe", "in", 50.1, "2026-12-29"), t("cbe", "in", 5, "2026-12-30")];
  const r = accountDayReport(accounts, txns, "2026-12-29");
  it("moves each account's balance but is not money in or out of the shop", () => {
    expect([r["tb"]?.closing, r["cbe"]?.closing]).toEqual([600, 450.1]);
    expect(accountDayTotals(Object.values(r))).toEqual({ opening: 1000, inflow: 50.1, outflow: 0, closing: 1050.1, current: 1055.1 });
    expect(accountTxnSource({ transfer_id: "t1" })).toBe("transfer");
    expect(accountTxnSource({ loan_repayment_id: "l" })).toBe("loan");
  });
  it("compares closing with the recorded balance and with the bank", () => {
    expect(closingCheck(r["tb"]!)).toEqual({ later: 0, matches: true, bankDifference: null });
    expect(closingCheck(r["cbe"]!, 440)).toEqual({ later: 5, matches: false, bankDifference: -10.1 });
    expect(closingCheck(r["cbe"]!, "450.10").bankDifference).toBe(0);
  });
});

describe("account names", () => {
  it("knows the banks and shows their name in the reader's language", () => {
    expect(accountBrand({ kind: "bank", nickname: "Commercial Bank" })?.mark).toBe("CBE");
    expect(accountName({ kind: "bank", nickname: "Bank of Abyssinia" }, "am")).toBe("አቢሲንያ ባንክ");
    expect(accountName({ kind: "telebirr", nickname: null }, "en")).toBe("Telebirr");
    expect(accountName({ kind: "bank", nickname: "CBE savings" }, "am")).toBe("CBE savings");
    expect(accountName({ kind: "bank", nickname: null }, "en")).toBe("");
  });
  it("keeps customer statements in Amharic", () => {
    expect(statementAccountLines([{ kind: "bank", nickname: "Commercial Bank", number: "1000" }, { kind: "telebirr", nickname: "Telebirr", number: "09" }])).toEqual(["ባንክ፦ ንግድ ባንክ · 1000", "ቴሌብር፦ 09"]);
  });
});
