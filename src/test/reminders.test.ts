import { expect, it } from "vitest";
import { reminderMessage, smsLink } from "@/lib/reminders";
it("reminder states the current balance in both languages", () => {
  const m = reminderMessage("Abebe", 1250.5);
  expect(m).toContain("ብር 1,250.50");
  expect(m).toContain("Br 1,250.50");
});
it("sms link targets the customer's phone", () => {
  expect(smsLink("+251 911 22 33 44", "hi")).toBe("sms:+251911223344?body=hi");
});
