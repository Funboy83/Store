import type { CatalogProduct } from './types';

/** e.g. "Apple iPhone 15 128GB Black" */
export function catalogDisplayName(p: Pick<CatalogProduct, 'brand' | 'model' | 'storage' | 'color'> & { carrier?: string }): string {
  return [p.brand, p.model, p.storage, p.color, p.carrier && p.carrier !== 'Unlocked' ? p.carrier : '']
    .filter(Boolean)
    .join(' ');
}

// Each phone needs 2 writes (stock unit + history); Firestore allows 500 per batch.
export const MAX_PHONES_PER_RECEIPT = 200;
