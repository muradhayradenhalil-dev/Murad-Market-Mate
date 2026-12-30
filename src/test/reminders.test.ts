import { expect, it } from "vitest";
import { smsLink } from "@/lib/reminders";
it("sms link targets the customer's phone", () => {
  expect(smsLink("+251 911 22 33 44", "hi")).toBe("sms:+251911223344?body=hi");
});
