'use server';

import { revalidatePath } from 'next/cache';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, doc, query, where, updateDoc } from 'firebase/firestore';
import type { Warranty } from '@/lib/types';
import { addMonths } from '@/lib/warranty-utils';

const DATA_PATH = 'app-data/cellsmart-data';
const WARRANTIES_COLLECTION = 'warranties';

function toWarranty(id: string, data: any): Warranty {
  return {
    id,
    imei: data.imei || '',
    inventoryId: data.inventoryId || '',
    catalogId: data.catalogId || undefined,
    productName: data.productName || '',
    customerId: data.customerId || '',
    customerName: data.customerName || '',
    customerPhone: data.customerPhone || '',
    invoiceId: data.invoiceId || '',
    invoiceNumber: data.invoiceNumber || '',
    months: Number(data.months) || 0,
    startDate: data.startDate || '',
    endDate: data.endDate || '',
    status: data.status === 'void' ? 'void' : 'active',
    voidReason: data.voidReason || undefined,
    notes: data.notes || '',
    createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
  };
}

export async function getWarranties(): Promise<Warranty[]> {
  if (!isConfigured) return [];
  try {
    const snap = await getDocs(collection(doc(db, DATA_PATH), WARRANTIES_COLLECTION));
    return snap.docs.map(d => toWarranty(d.id, d.data())).sort((a, b) => b.startDate.localeCompare(a.startDate));
  } catch (error) {
    console.error('Error fetching warranties:', error);
    return [];
  }
}

export async function getWarrantiesForImei(imeis: string[]): Promise<Warranty[]> {
  if (!isConfigured || imeis.length === 0) return [];
  try {
    const snap = await getDocs(query(collection(doc(db, DATA_PATH), WARRANTIES_COLLECTION), where('imei', 'in', imeis.slice(0, 30))));
    return snap.docs.map(d => toWarranty(d.id, d.data())).sort((a, b) => b.startDate.localeCompare(a.startDate));
  } catch (error) {
    console.error('Error fetching warranties for IMEI:', error);
    return [];
  }
}

/** Change a warranty's length (KiotViet lets staff adjust the warranty of one sale). */
export async function updateWarrantyMonths(id: string, startDate: string, months: number): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };
  if (!Number.isInteger(months) || months < 0 || months > 120) return { success: false, error: 'Months must be between 0 and 120.' };
  try {
    await updateDoc(doc(doc(db, DATA_PATH), `${WARRANTIES_COLLECTION}/${id}`), {
      months,
      endDate: addMonths(startDate, months),
    });
    revalidatePath('/dashboard/warranties');
    return { success: true };
  } catch (error) {
    console.error('Error updating warranty:', error);
    return { success: false, error: 'Failed to update warranty.' };
  }
}
