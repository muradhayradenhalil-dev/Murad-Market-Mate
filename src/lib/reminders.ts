/** Bilingual payment reminder with the customer's current balance. */
export function reminderMessage(name: string, balance: number, shopEn = "Murad Shop", shopAm = "ሙራድ ሱቅ") {
  const amt = balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    `ሰላም ${name}፣ በ${shopAm} ያለብዎ ቀሪ ዕዳ ብር ${amt} ነው። እባክዎ በቅርቡ ይክፈሉ። እናመሰግናለን!\n` +
    `Hello ${name}, your balance at ${shopEn} is Br ${amt}. Please pay at your earliest convenience. Thank you!`
  );
}
export function smsLink(phone: string, text: string) {
  return `sms:${phone.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`;
}
export function telegramLink(text: string) {
  return `https://t.me/share/url?url=${encodeURIComponent(" ")}&text=${encodeURIComponent(text)}`;
}
