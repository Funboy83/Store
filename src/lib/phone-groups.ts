import type { Product } from './types';
import { digitsOnly, foldText } from './search-utils';

export type PhoneGroup = {
  key: string;
  brand: string;
  model: string;
  storage: string;
  color: string;
  carrier: string;
  phones: Product[];
  available: number;
  sold: number;
  minPrice: number;
  maxPrice: number;
};

const clean = (value: string | undefined | null) => (value ?? '').trim().replace(/\s+/g, ' ');

/** Phones with no carrier are unlocked, like in the catalog names. */
const carrierOf = (p: Product) => clean(p.carrier) || 'Unlocked';

/** Same brand, model, storage, color and carrier: the fields that make a catalog entry unique. */
function groupKey(p: Product): string {
  return [p.brand, p.model, p.storage, p.color, carrierOf(p)].map(v => foldText(clean(v))).join('|');
}

/** Puts identical phone models together, in model order, with the newest phones first inside each group. */
export function groupPhones(phones: Product[]): PhoneGroup[] {
  const groups = new Map<string, PhoneGroup>();
  for (const p of phones) {
    const key = groupKey(p);
    const price = Number(p.price) || 0;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        brand: clean(p.brand),
        model: clean(p.model),
        storage: clean(p.storage),
        color: clean(p.color),
        carrier: carrierOf(p),
        phones: [],
        available: 0,
        sold: 0,
        minPrice: price,
        maxPrice: price,
      };
      groups.set(key, g);
    }
    g.phones.push(p);
    if (p.status === 'Available') g.available++;
    if (p.status === 'Sold') g.sold++;
    g.minPrice = Math.min(g.minPrice, price);
    g.maxPrice = Math.max(g.maxPrice, price);
  }

  const byText = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
  const result = [...groups.values()];
  result.forEach(g => g.phones.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')));
  return result.sort((a, b) =>
    byText(a.brand, b.brand) || byText(a.model, b.model) || byText(a.color, b.color) ||
    byText(a.storage, b.storage) || byText(a.carrier, b.carrier)
  );
}

const words = (query: string) => foldText(query).split(/\s+/).filter(Boolean);

/** 4+ characters with a digit can be part of an IMEI/serial. Shorter numbers ("18") are model numbers. */
function matchesImei(p: Product, word: string): boolean {
  return word.length >= 4 && digitsOnly(word).length > 0 && foldText(p.imei).includes(word);
}

/** True when a word of the search is (part of) this phone's IMEI/serial. */
export function isImeiMatch(p: Product, query: string): boolean {
  return words(query).some(w => matchesImei(p, w));
}

/** Every word must match the start of a word in the phone's details, or part of its IMEI. "18 pro burg" works. */
export function phoneMatches(p: Product, query: string): boolean {
  const details = foldText(
    [p.brand, p.model, p.storage, p.color, carrierOf(p), p.grade, p.condition, p.supplierName, p.receiptNumber].filter(Boolean).join(' ')
  );
  const tokens = details.split(/\s+/);
  const joined = foldText([p.brand, p.model, p.storage, p.color].filter(Boolean).join('')).replace(/\s/g, '');
  return words(query).every(w =>
    tokens.some(t => t.startsWith(w)) || (w.length >= 4 && joined.includes(w)) || matchesImei(p, w)
  );
}
