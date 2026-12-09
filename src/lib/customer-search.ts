// Spelling-tolerant customer search shared by New Sale and Credit.
// Amharic has letters that sound the same (ሀ/ሐ/ኀ, ሰ/ሠ, አ/ዐ, ጸ/ፀ), so they are folded together.
const FAMILY: Record<number, number> = { 0x1210: 0x1200, 0x1280: 0x1200, 0x1220: 0x1230, 0x12d0: 0x12a0, 0x1340: 0x1338 };

export function normalizeName(s: string): string {
  let out = "";
  for (const ch of s.normalize("NFC").toLowerCase()) {
    let cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x1200 && cp <= 0x137f) {
      const base = cp - ((cp - 0x1200) % 8);
      const order = cp - base;
      const folded = FAMILY[base] ?? base;
      // ሃ and ኣ are written interchangeably with ሀ and አ
      cp = folded + ((folded === 0x1200 || folded === 0x12a0) && order === 3 ? 0 : order);
    }
    out += String.fromCodePoint(cp);
  }
  return out.replace(/[\s.\-_]+/g, " ").trim();
}

const phoneDigits = (s: string) => s.replace(/\D/g, "").replace(/^(251|0)/, "");

/** Customers matching the typed text, best matches (name starts with it) first. */
export function searchCustomers<T extends { name: string; phone?: string | null }>(list: T[], query: string): T[] {
  const q = normalizeName(query);
  if (!q) return list;
  const digits = phoneDigits(query);
  const scored: { c: T; score: number }[] = [];
  for (const c of list) {
    const n = normalizeName(c.name);
    let score = n.startsWith(q) ? 0 : n.split(" ").some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : -1;
    if (score < 0 && digits.length >= 3 && c.phone && phoneDigits(c.phone).includes(digits)) score = 3;
    if (score >= 0) scored.push({ c, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((x) => x.c);
}
