import { describe, expect, it } from "vitest";
import { matchSms, parsePaymentSms } from "@/lib/payment-sms";

describe("reading a payment SMS", () => {
  it("reads a Telebirr message without mistaking the balance for the payment", () => {
    expect(parsePaymentSms("Dear Murad\nYou have received ETB 1,500.50 from Abebe Kebede(2519****5678) on 24/12/2026 10:20:33. Your transaction number is CLO5AB12CD. Your current E-Money Account balance is ETB 9,234.00. Thank you for using telebirr")).toEqual({
      method: "telebirr", direction: "in", amount: 1500.5, reference: "CLO5AB12CD", sender: "Abebe Kebede", date: "2026-12-24", accountTail: "",
    });
  });
  it("reads a bank credit message and the account it went to", () => {
    expect(parsePaymentSms("Dear Murad your Account 1*****3585 has been Credited with ETB 2,000.00 from Hana Tesfaye, on 24/12/2026 at 10:20:33 with Ref No FT26358ABCDE Your Current Balance is ETB 10,000.00. Thank you for Banking with CBE!")).toEqual({
      method: "bank", direction: "in", amount: 2000, reference: "FT26358ABCDE", sender: "Hana Tesfaye", date: "2026-12-24", accountTail: "3585",
    });
  });
  it("skips a balance written before the payment", () => {
    expect(parsePaymentSms("Your balance is ETB 900.00. You have received ETB 50 from Sara Ali on 01/02/2026.").amount).toBe(50);
  });
  it("tells money sent from money received", () => {
    expect(parsePaymentSms("You have transferred ETB 300.00 to Sara (2519****1111) on 24/12/2026. Your transaction number is CLO5AB12CE. telebirr").direction).toBe("out");
  });
  it("leaves unclear parts empty instead of guessing", () => {
    expect(parsePaymentSms("hello, please call me")).toMatchObject({ direction: null, amount: null, reference: "", date: null });
    expect(parsePaymentSms("received ETB 5 on 31/02/2026").date).toBeNull();
  });
});

describe("matching an SMS to a record", () => {
  const item = (price: number) => [{ quantity: 1, unit_price: price, unit_cost: 0 }];
  const sales = [
    { id: "far", sale_date: "2026-12-20", payment_method: "telebirr", sale_items: item(500) },
    { id: "next", sale_date: "2026-12-25", payment_method: "telebirr", sale_items: item(500) },
    { id: "cash", sale_date: "2026-12-24", payment_method: "cash", sale_items: item(500) },
    { id: "cents", sale_date: "2026-12-24", payment_method: "telebirr", sale_items: item(500.01) },
    { id: "used", sale_date: "2026-12-24", payment_method: "telebirr", sale_items: item(500) },
  ];
  const payments = [{ id: "pay", paid_on: "2026-12-24", method: "telebirr", amount: 500, customer_id: "c" }];
  it("offers only the same amount and type, close in time and not already confirmed", () => {
    const r = matchSms({ method: "telebirr", amount: 500, date: "2026-12-24" }, sales, payments, () => "አበበ", [{ sale_id: "used", debt_payment_id: null }]);
    expect(r.map((x) => [x.kind, x.id])).toEqual([["payment", "pay"], ["sale", "next"]]);
    expect(r[0]?.customer).toBe("አበበ");
  });
});
