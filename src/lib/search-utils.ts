/**
 * Helpers for typing-to-search people (customers, suppliers).
 * Names are often Vietnamese and typed without accents, so matching ignores
 * accents and case. Phone numbers match on digits only, so "555-1234",
 * "(555) 1234" and "5551234" all find the same person.
 */

export function foldText(value: string | undefined | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function digitsOnly(value: string | undefined | null): string {
  return (value ?? '').replace(/\D/g, '');
}

/** True when the query looks like a phone number rather than a name. */
export function looksLikePhone(query: string): boolean {
  const digits = digitsOnly(query);
  return digits.length >= 3 && digits.length >= query.replace(/[\s()+\-.]/g, '').length;
}

/**
 * Scores how well `query` matches a record. 0 means no match; higher is better.
 * Every word of the query must appear somewhere in the text fields.
 */
export function matchScore(query: string, fields: { name: string; phone?: string; extra?: (string | undefined)[] }): number {
  const q = foldText(query);
  if (!q) return 1;

  const name = foldText(fields.name);
  const qDigits = digitsOnly(query);
  const phoneDigits = digitsOnly(fields.phone);

  if (qDigits.length >= 3 && looksLikePhone(query)) {
    if (phoneDigits.includes(qDigits)) return phoneDigits.endsWith(qDigits) || phoneDigits.startsWith(qDigits) ? 90 : 70;
  }

  if (name === q) return 100;
  if (name.startsWith(q)) return 80;

  const haystack = [name, foldText(fields.phone), ...(fields.extra ?? []).map(foldText)].join(' ');
  const words = q.split(/\s+/).filter(Boolean);
  if (words.every(w => haystack.includes(w))) {
    // Prefer matches where a name word starts with the first query word
    return name.split(/\s+/).some(part => part.startsWith(words[0])) ? 60 : 40;
  }
  return 0;
}
