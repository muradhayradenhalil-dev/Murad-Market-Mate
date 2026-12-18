import { expect, it } from "vitest";
import { reminderMessage, smsLink } from "@/lib/reminders";
it("reminder states the current balance in both languages", () => {
  const m = reminderMessage("Abebe", 1250.5);
  expect(m).toContain("ብር 1,250.50");
  expect(m).toContain("Br 1,250.50");
});
it("installment reminder states the installment and the full balance, not the installment as the balance", () => {
  const m = reminderMessage("Abebe", 1000, undefined, undefined, "2026-12-18", 100);
  expect(m).toContain("installment of Br 100.00 is due on 2026-12-18");
  expect(m).toContain("total balance is Br 1,000.00");
});
it("sms link targets the customer's phone", () => {
  expect(smsLink("+251 911 22 33 44", "hi")).toBe("sms:+251911223344?body=hi");
});
