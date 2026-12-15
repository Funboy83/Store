import type { CatalogProduct } from './types';

/** e.g. "Apple iPhone 15 128GB Black" */
export function catalogDisplayName(p: Pick<CatalogProduct, 'brand' | 'model' | 'storage' | 'color'> & { carrier?: string }): string {
  return [p.brand, p.model, p.storage, p.color, p.carrier && p.carrier !== 'Unlocked' ? p.carrier : '']
    .filter(Boolean)
    .join(' ');
}

// Each phone needs 2 writes (stock unit + history); Firestore allows 500 per batch.
export const MAX_PHONES_PER_RECEIPT = 200;

/**
 * UPC as digits only. Scanners can read the same box as a 12-digit UPC-A or a
 * 13/14-digit EAN/GTIN padded with leading zeros, so those zeros are dropped
 * down to 12 digits.
 */
export function normalizeUpc(value: string | null | undefined): string {
  let digits = (value ?? '').replace(/\D/g, '');
  while (digits.length > 12 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function isValidUpc(value: string): boolean {
  return /^\d{8,14}$/.test(normalizeUpc(value));
}

/** Part / model number such as "MG1D4LL/A": uppercase, no spaces. */
export function normalizePartNumber(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/\s/g, '');
}

/**
 * Finds the catalog product whose UPC or part number matches a scanned code.
 * Apple labels encode the part number with a "1P" prefix, so that is accepted too.
 */
export function findCatalogByCode<T extends Pick<CatalogProduct, 'upc' | 'partNumber'>>(
  catalog: T[],
  code: string
): T | undefined {
  const raw = (code ?? '').trim();
  if (!raw) return undefined;
  const upc = /^\d+$/.test(raw.replace(/[\s-]/g, '')) ? normalizeUpc(raw) : '';
  const part = normalizePartNumber(raw);
  const partNo1P = part.startsWith('1P') ? part.slice(2) : '';
  return catalog.find(p =>
    (upc && p.upc && normalizeUpc(p.upc) === upc) ||
    (p.partNumber && (normalizePartNumber(p.partNumber) === part || normalizePartNumber(p.partNumber) === partNo1P))
  );
}

/** True for a 12-digit UPC-A or 13-digit EAN-13 whose check digit is right. */
export function looksLikeUpc(value: string): boolean {
  const digits = (value ?? '').replace(/[\s-]/g, '');
  if (!/^\d{12,13}$/.test(digits)) return false;
  const body = digits.slice(0, -1).split('').map(Number).reverse();
  const sum = body.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}
