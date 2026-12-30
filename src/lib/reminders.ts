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
