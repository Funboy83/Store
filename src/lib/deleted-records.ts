import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const DATA_PATH = 'app-data/cellsmart-data';
export const DELETED_COLLECTION = 'deleted_records';

/** Collections whose deleted records are kept, with the name shown in Settings > Deleted Items. */
export const RESTORABLE = {
  suppliers: 'Supplier',
  parts: 'Part',
  'general-inventory': 'Item',
  'purchase-orders': 'Purchase order',
  categories: 'Category',
  subcategories: 'Sub-category',
  fieldTemplates: 'Custom field',
} as const;

export type RestorableCollection = keyof typeof RESTORABLE;

/**
 * Takes a record off its list but keeps all of it, tagged as deleted, so it can be restored.
 * Use this instead of deleteDoc for anything a person entered.
 */
export async function moveToDeleted(from: RestorableCollection, id: string, name?: string): Promise<void> {
  const dataDocRef = doc(db, DATA_PATH);
  const ref = doc(dataDocRef, from, id);
  await runTransaction(db, async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error('This record was already deleted.');
    const data = snap.data();
    transaction.set(doc(dataDocRef, DELETED_COLLECTION, `${from}_${id}`), {
      from,
      recordId: id,
      name: name || data.name || data.label || id,
      data,
      deletedAt: serverTimestamp(),
    });
    transaction.delete(ref);
  });
}
