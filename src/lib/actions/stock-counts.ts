'use server';

import { revalidatePath } from 'next/cache';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, doc, addDoc, query, where, serverTimestamp } from 'firebase/firestore';
import { normalizeImei } from '@/lib/imei';

const DATA_PATH = 'app-data/cellsmart-data';
const STOCK_COUNTS_COLLECTION = 'stock_counts';

export type StockCountRecord = {
  id: string;
  createdAt: string;
  scope: string; // e.g. "All phones" or a brand
  expected: number;
  matched: string[];
  missing: string[];
  extra: string[];
  notes?: string;
};

/** Status of IMEIs that were scanned but are not in stock (e.g. Sold), to explain "extra" phones. */
export async function getImeiStatuses(rawImeis: string[]): Promise<Record<string, string>> {
  if (!isConfigured) return {};
  const imeis = [...new Set(rawImeis.map(normalizeImei).filter(Boolean))];
  const result: Record<string, string> = {};
  const ref = collection(doc(db, DATA_PATH), 'inventory');
  for (let i = 0; i < imeis.length; i += 30) {
    const snap = await getDocs(query(ref, where('imei', 'in', imeis.slice(i, i + 30))));
    snap.docs.forEach(d => {
      const { imei, status } = d.data();
      // Prefer "Available" if the IMEI has several records
      if (result[imei] !== 'Available') result[imei] = status;
    });
  }
  return result;
}

export async function saveStockCount(input: Omit<StockCountRecord, 'id' | 'createdAt'>): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };
  try {
    await addDoc(collection(doc(db, DATA_PATH), STOCK_COUNTS_COLLECTION), {
      ...input,
      createdAt: serverTimestamp(),
    });
    revalidatePath('/dashboard/inventory/stock-count');
    return { success: true };
  } catch (error) {
    console.error('Error saving stock count:', error);
    return { success: false, error: 'Failed to save stock count.' };
  }
}

export async function getStockCounts(): Promise<StockCountRecord[]> {
  if (!isConfigured) return [];
  try {
    const snap = await getDocs(collection(doc(db, DATA_PATH), STOCK_COUNTS_COLLECTION));
    return snap.docs
      .map(d => {
        const data = d.data();
        return {
          id: d.id,
          createdAt: data.createdAt?.toDate?.()?.toISOString() || '',
          scope: data.scope || 'All phones',
          expected: data.expected || 0,
          matched: data.matched || [],
          missing: data.missing || [],
          extra: data.extra || [],
          notes: data.notes || '',
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.error('Error fetching stock counts:', error);
    return [];
  }
}
