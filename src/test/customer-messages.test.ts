import { describe, expect, it } from "vitest";
import {
  DEFAULT_SMS_TEMPLATE,
  chatMessage,
  defaultChannel,
  hasLatin,
  messageAmount,
  messageName,
  smsMessage,
  templateIssues,
} from "@/lib/customer-messages";
import { customerStatementDoc } from "@/lib/customer-statements";
import { customerLedger } from "@/lib/finance";
import { reminderMessage } from "@/lib/reminders";

describe("SMS message", () => {
  it("matches the owner's example: greeting with title, how are you, balance, gentle request, thanks", () => {
    const { text, shortened } = smsMessage(null, {
      name: "አበበ",
      title: "ato",
      balance: 15450,
      shop: "ሙራድ ሾፕ",
    });
    expect(text).toBe(
      "ሰላም አቶ አበበ፣ እንዴት ነዎት? በሙራድ ሾፕ ያለዎት ቀሪ ሂሳብ 15,450 ብር ነው። በተመቸዎት ጊዜ ቢያስተካክሉልን ደስ ይለናል። እናመሰግናለን!",
    );
    expect(shortened).toBe(false);
    expect(text.length).toBeLessThan(120);
  });

  it("stays under 120 characters and Amharic only, whatever the name, shop or template", () => {
    const cases = [
      smsMessage(null, { name: "አብዱልአዚዝ መሐመድ አህመድ ሁሴን ዑመር", title: "weyzero", balance: 70250.5, shop: "ሙራድ ሾፕ" }),
      smsMessage(null, { name: "Abebe Kebede", title: "ato", balance: 900, shop: "Murad Shop" }),
      smsMessage("Hello {ስም} pay {ቀሪ}", { name: "አበበ", balance: 50 }),
      smsMessage(`${DEFAULT_SMS_TEMPLATE} ${"በጣም ".repeat(30)}`, { name: "አበበ", balance: 50 }),
    ];
    for (const c of cases) {
      expect(c.text.length).toBeLessThan(120);
      expect(hasLatin(c.text)).toBe(false);
      expect(c.text.endsWith("እናመሰግናለን!")).toBe(true);
    }
    expect(cases[0]?.shortened).toBe(true);
    expect(cases[0]?.text).toContain("70,250.50 ብር");
    expect(cases[1]?.text.startsWith("ሰላም፣")).toBe(true);
    expect(cases[1]?.text).toContain("በሱቃችን");
  });

  it("uses the owner's own wording and placeholders", () => {
    expect(
      smsMessage("ሰላም {ስም}፣ {ሱቅ}፦ {ቀሪ} ብር። እናመሰግናለን!", {
        name: "ሲቲና",
        title: "weyzero",
        balance: 300,
        shop: "ሙራድ ሱቅ",
      }).text,
    ).toBe("ሰላም ወይዘሮ ሲቲና፣ ሙራድ ሱቅ፦ 300 ብር። እናመሰግናለን!");
  });
});

describe("names, amounts and channel", () => {
  it("adds the title only when one is set", () => {
    expect(messageName("አበበ", "ato")).toBe("አቶ አበበ");
    expect(messageName("ሲቲና", "weyzero")).toBe("ወይዘሮ ሲቲና");
    expect(messageName("ሲቲና", null)).toBe("ሲቲና");
  });
  it("formats balances like 15,450", () => {
    expect(messageAmount(15450)).toBe("15,450");
    expect(messageAmount(15450.5)).toBe("15,450.50");
  });
  it("defaults to SMS below the threshold and to the Telegram PDF above it (default 1,000 Br)", () => {
    expect(defaultChannel(999, null)).toBe("sms");
    expect(defaultChannel(1000, null)).toBe("sms");
    expect(defaultChannel(1000.01, null)).toBe("telegram");
    expect(defaultChannel(4000, 5000)).toBe("sms");
    expect(defaultChannel(6000, "5000")).toBe("telegram");
  });
});

describe("Telegram / WhatsApp message", () => {
  it("is warm, says the statement is attached and ends with thanks", () => {
    const text = chatMessage(null, { name: "አበበ", title: "ato", balance: 15450 });
    expect(text.startsWith("ሰላም አቶ አበበ፣ እንዴት ነዎት?")).toBe(true);
    expect(text).toContain("15,450 ብር");
    expect(text).toContain("ተያይዟል");
    expect(text).toContain("በተመቸዎት ጊዜ ቢያስተካክሉልን ደስ ይለናል");
    expect(text.endsWith("እናመሰግናለን!")).toBe(true);
  });
});

describe("template checks", () => {
  it("flags English letters, a missing balance and an over-long SMS", () => {
    expect(templateIssues("sms", DEFAULT_SMS_TEMPLATE)).toEqual([]);
    expect(templateIssues("sms", "Hello {ስም}")).toEqual(["latin", "noBalance"]);
    expect(templateIssues("sms", `{ቀሪ} ${"ሀ".repeat(130)}`)).toEqual(["tooLong"]);
    expect(templateIssues("chat", "Hello {ቀሪ}")).toEqual([]);
  });
});

describe("quick reminders", () => {
  it("are polite: no demand to pay, always thanks", () => {
    for (const m of [
      reminderMessage("አበበ", 500),
      reminderMessage("አበበ", 500, undefined, "2026-12-30", 100),
    ]) {
      expect(m).toContain("እንዴት ነዎት?");
      expect(m).not.toContain("መከፈል አለበት");
      expect(m).not.toContain("ይክፈሉ");
      expect(m.endsWith("እናመሰግናለን!")).toBe(true);
    }
  });
});

describe("PDF statement content", () => {
  const sales = [
    {
      id: "s1",
      sale_date: "2026-01-05",
      created_at: "2026-01-05T08:00:00Z",
      payment_method: "credit",
      customer_id: "c1",
      sale_items: [
        {
          id: "i1",
          item_name: "ስኳር",
          created_at: "2026-01-05T08:00:00Z",
          quantity: 3,
          unit_price: 120,
          unit_cost: 95,
        },
      ],
    },
  ];
  const pays = [
    {
      id: "p1",
      customer_id: "c1",
      paid_on: "2026-01-20",
      created_at: "2026-01-20T12:00:00Z",
      amount: 100,
      method: "telebirr",
    },
  ];
  const ledger = customerLedger("c1", sales, pays);

  it("carries items, payments, totals and payment details, and never cost or profit", () => {
    const doc = customerStatementDoc({
      shopName: "ሙራድ ሾፕ",
      date: "2026-12-19",
      customerName: "አቶ አበበ",
      ledger,
      accounts: [{ kind: "telebirr", nickname: "ቴሌብር", number: "0929129146" }, { kind: "bank", nickname: "ንግድ ባንክ", number: "59224425" }],
    });
    expect(doc.items).toEqual([
      { date: "2026-01-05", name: "ስኳር", quantity: 3, price: 120, total: 360 },
    ]);
    expect(doc.payments).toEqual([{ date: "2026-01-20", method: "telebirr", amount: 100 }]);
    expect(doc).toMatchObject({
      purchases: 360,
      paid: 100,
      balance: 260,
      paymentDetails: ["ቴሌብር፦ 0929129146", "ባንክ፦ ንግድ ባንክ · 59224425"],
    });
    const json = JSON.stringify(doc);
    expect(json).not.toMatch(/cost|profit|margin/i);
    expect(json).not.toContain("95");
  });

  it("refuses items without an Amharic name", () => {
    const latin = customerLedger(
      "c1",
      [{ ...sales[0]!, sale_items: [{ ...sales[0]!.sale_items[0]!, item_name: "Acer" }] }],
      [],
    );
    expect(() =>
      customerStatementDoc({
        shopName: "ሙራድ ሾፕ",
        date: "2026-12-19",
        customerName: "አበበ",
        ledger: latin,
      }),
    ).toThrow("amharic_name_required");
  });
});
