/** One saved format for phone numbers: +251 and nine digits. Same rule as normalize_et_phone in the database. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const text = raw?.trim() ?? "";
  if (!text) return null;
  const digits = text.replace(/\D/g, "");
  if (/^(00251|251|0)[1-9]\d{8}$/.test(digits)) return `+251${digits.slice(-9)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return text;
}

/** True for an empty number, an Ethiopian number, or a full foreign number written with +. */
export function validPhone(raw: string | null | undefined) {
  const n = normalizePhone(raw);
  return n === null || /^\+251[1-9]\d{8}$/.test(n) || /^\+(?!251)[\d ()-]{8,20}$/.test(n);
}
