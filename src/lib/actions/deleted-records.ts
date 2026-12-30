'use server';

import { revalidatePath } from 'next/cache';
import { collection, doc, getDocs, runTransaction } from 'firebase/firestore';
import { db, isConfigured } from '@/lib/firebase';
import { DELETED_COLLECTION, RESTORABLE, type RestorableCollection } from '@/lib/deleted-records';

const DATA_PATH = 'app-data/cellsmart-data';

export type DeletedRecord = { id: string; kind: string; name: string; deletedAt: string };

export async function getDeletedRecords(): Promise<DeletedRecord[]> {
  if (!isConfigured) return [];
  const snap = await getDocs(collection(doc(db, DATA_PATH), DELETED_COLLECTION));
  return snap.docs
    .map(d => {
      const data = d.data();
      return {
        id: d.id,
        kind: RESTORABLE[data.from as RestorableCollection] ?? 'Record',
        name: String(data.name || ''),
        deletedAt: data.deletedAt?.toDate?.()?.toISOString() || '',
      };
    })
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

/** Puts a deleted record back with its old id, so everything that pointed to it works again. */
export async function restoreDeletedRecord(id: string): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const deletedRef = doc(dataDocRef, DELETED_COLLECTION, id);
    const problem = await runTransaction(db, async transaction => {
      const snap = await transaction.get(deletedRef);
      if (!snap.exists()) return 'This record was already restored.';
      const { from, recordId, data } = snap.data();
      if (!(from in RESTORABLE)) return 'This record can not be restored here.';
      const ref = doc(dataDocRef, from, recordId);
      if ((await transaction.get(ref)).exists()) return 'This record is already on its list.';
      if (from === 'subcategories' && data.categoryId) {
        const category = await transaction.get(doc(dataDocRef, 'categories', data.categoryId));
        if (!category.exists()) return 'Restore its category first.';
      }
      transaction.set(ref, data);
      transaction.delete(deletedRef);
      return undefined;
    });
    if (problem) return { success: false, error: problem };
    revalidatePath('/dashboard', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error restoring record:', error);
    return { success: false, error: 'Failed to restore.' };
  }
}
