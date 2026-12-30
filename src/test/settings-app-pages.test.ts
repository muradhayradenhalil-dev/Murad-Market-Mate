import { afterEach, describe, expect, it } from "vitest";
import { alertState, lowStockText, paymentText } from "@/lib/alerts";
import { ONE_PART_SMS_TEMPLATE, sampleVars, smsMessage, smsParts } from "@/lib/customer-messages";
import { deviceName } from "@/lib/devices";
import { formatBirr, formatDate, formatMoney, setRegion, withCurrency } from "@/lib/format";
import { MODULES, moduleAllows, moduleChoices, moduleDefaults, moduleState } from "@/lib/modules";
import { moreItemsFor } from "@/lib/nav";
import { SETTINGS_PAGES } from "@/lib/settings-pages";
import { reminderMessage } from "@/lib/reminders";

describe("Modules", () => {
  it("starts from the business type: a pharmacy does not see Equb", () => {
    expect(moduleDefaults("pharmacy").equb).toBe(false);
    expect(MODULES.every((m) => moduleDefaults("retail")[m])).toBe(true);
    expect(MODULES.every((m) => moduleState(null)[m])).toBe(true);
  });
  it("keeps the owner's own choice over the default, and stores only that", () => {
    const own = { ...moduleDefaults("pharmacy"), equb: true };
    expect(moduleChoices(own, "pharmacy")).toEqual({ equb: true });
    expect(moduleState({ business_type: "pharmacy", modules: { equb: true, scan: false } })).toMatchObject({ equb: true, scan: false, suppliers: true });
  });
  it("hides a switched-off module from More and blocks its page only", () => {
    const m = { ...moduleDefaults("retail"), equb: false, voice: false };
    expect(moreItemsFor("owner", undefined, m).map((i) => i.to)).not.toContain("/equb");
    expect(moreItemsFor("owner", undefined, m).map((i) => i.to)).toContain("/loans");
    expect(moduleAllows(m, "/equb")).toBe(false);
    expect(moduleAllows(m, "/dashboard")).toBe(true);
    expect(moduleAllows(undefined, "/equb")).toBe(true);
  });
});

describe("Notifications", () => {
  it("keeps the credit alerts phones already had, and starts everything else off", () => {
    expect(alertState({})).toEqual({ overdue_credit: { push: true, email: false }, low_stock: { push: false, email: false }, payment_received: { push: false, email: false } });
    expect(alertState({ overdue_credit: { push: false } }).overdue_credit.push).toBe(false);
  });
  it("says what happened", () => {
    expect(lowStockText([{ name: "ሻማ", stock: 2 }], false)).toEqual({ title: "1 product is running low", body: "ሻማ · 2" });
    expect(paymentText({ customer: "አበበ", amount: 1500, method: "telebirr", by: "Sara" }, false).body).toBe("አበበ · 1,500.00 · telebirr · Sara");
  });
});

describe("Language and region", () => {
  afterEach(() => setRegion(null));
  it("labels amounts with the shop's currency without converting them", () => {
    expect(formatMoney(50, "en")).toBe("Br 50.00");
    setRegion({ currency: "USD" });
    expect(formatMoney(50, "en")).toBe("$ 50.00");
    expect(formatBirr(100, "en")).toBe("Br 100.00");
    expect(withCurrency("ቴሌብር 50 ብር፣ ብርሃን", "am")).toBe("ቴሌብር 50 ዶላር፣ ብርሃን");
    expect(withCurrency("Telebirr (Br)", "en")).toBe("Telebirr ($)");
    expect(smsMessage(null, { name: "ብር ሱቅ", balance: 10, shop: "ሙራድ" }).text).toMatch(/ብር ሱቅ.*10 ዶላር/);
    expect(reminderMessage("አበበ", 10, "ሙራድ ሱቅ")).toContain("ዶላር 10.00");
  });
  it("writes dates in the chosen format", () => {
    expect(formatDate("2026-12-30", "en")).toBe("Wed, 30 Dec 2026");
    setRegion({ date_format: "dmy" });
    expect(formatDate("2026-12-30", "en")).toBe("30/12/2026");
    setRegion({ date_format: "ymd" });
    expect(formatDate("2026-12-30", "am")).toBe("2026-12-30");
    setRegion({ date_format: "ethiopian" });
    expect(formatDate("2026-12-30", "en")).toBe("Wed, 21 Tahsas 2019");
    expect(formatDate("2026-12-30", "am")).toMatch(/21.*2019$/);
  });
});

it("names a signed-in device", () => {
  expect(deviceName("Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36")).toBe("Chrome · Android");
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari · iPhone");
  expect(deviceName(null)).toBe("");
});

it("counts paid SMS parts: 70 Amharic characters in one, 67 in each when split", () => {
  expect(smsParts("ሀ".repeat(70))).toMatchObject({ parts: 1, left: 0 });
  expect(smsParts("ሀ".repeat(71)).parts).toBe(2);
  expect(smsParts("ሀ".repeat(134)).parts).toBe(2);
  expect(smsParts("ሀ".repeat(135)).parts).toBe(3);
  expect(smsParts(smsMessage(ONE_PART_SMS_TEMPLATE, sampleVars("ሙራድ ሾፕ")).text).parts).toBe(1);
});
it("puts Shop profile first and Backup last", () => {
  expect(SETTINGS_PAGES[0]).toBe("shop");
  expect(SETTINGS_PAGES.at(-1)).toBe("backup");
});
