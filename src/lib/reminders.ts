import { currencyWord } from "./format";
import { DEFAULT_SHOP_NAME } from "./customer-messages";

/** Polite Amharic customer payment reminder with the amount to pay and, when known, its due date. */
export function reminderMessage(
  name: string,
  balance: number,
  shopAm = DEFAULT_SHOP_NAME,
  due?: string | null,
  installment?: number,
) {
  const fmt = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amt = fmt(balance);
  // Only the wording is relabelled, never the customer or shop name.
  const br = currencyWord("am");
  if (installment != null)
    return `ሰላም ${name}፣ እንዴት ነዎት? በ${shopAm} የክፍል ክፍያዎ ${br} ${fmt(installment)}${due ? ` በ${due}` : ""} ይጠበቃል። ጠቅላላ ቀሪ ሂሳብዎ ${br} ${amt} ነው። በተመቸዎት ጊዜ ቢያስተካክሉልን ደስ ይለናል። እናመሰግናለን!`;
  return `ሰላም ${name}፣ እንዴት ነዎት? በ${shopAm} ያለዎት ቀሪ ሂሳብ ${br} ${amt} ነው።${due ? ` የመክፈያ ቀን፦ ${due}።` : ""} በተመቸዎት ጊዜ ቢያስተካክሉልን ደስ ይለናል። እናመሰግናለን!`;
}
export function smsLink(phone: string, text: string) {
  return `sms:${phone.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`;
}
/** WhatsApp click-to-chat link; local Ethiopian numbers (09…/07…) get the 251 country code. */
export function whatsappLink(phone: string, text: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) digits = `251${digits.slice(1)}`;
  else if (digits.length === 9 && /^[79]/.test(digits)) digits = `251${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
export function telegramLink(text: string) {
  return `https://t.me/share/url?url=${encodeURIComponent(" ")}&text=${encodeURIComponent(text)}`;
}
