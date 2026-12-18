/** Bilingual payment reminder with the amount to pay and, when known, its due date. */
export function reminderMessage(name: string, balance: number, shopEn = "Murad Shop", shopAm = "ሙራድ ሱቅ", due?: string | null, installment?: number) {
  const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amt = fmt(balance);
  if (installment != null) {
    const part = fmt(installment);
    return (
      `ሰላም ${name}፣ በ${shopAm} የክፍል ክፍያዎ ብር ${part}${due ? ` በ${due}` : ""} መከፈል አለበት። ጠቅላላ ቀሪ ዕዳዎ ብር ${amt} ነው። እናመሰግናለን!\n` +
      `Hello ${name}, an installment of Br ${part} is due${due ? ` on ${due}` : ""} at ${shopEn}. Your total balance is Br ${amt}. Thank you!`
    );
  }
  return (
    `ሰላም ${name}፣ በ${shopAm} ያለብዎ ቀሪ ዕዳ ብር ${amt} ነው።${due ? ` የመክፈያ ቀን፦ ${due}።` : ""} እባክዎ በቅርቡ ይክፈሉ። እናመሰግናለን!\n` +
    `Hello ${name}, your balance at ${shopEn} is Br ${amt}.${due ? ` Due date: ${due}.` : ""} Please pay at your earliest convenience. Thank you!`
  );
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
