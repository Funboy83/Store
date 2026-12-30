
'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, addDoc, doc, updateDoc, deleteField, runTransaction, serverTimestamp, query, where, getDoc } from 'firebase/firestore';
import type { Product } from '@/lib/types';
import { MOCK_PRODUCTS } from '../mock-data';
import { normalizeImei, IMEI_OR_SERIAL_PATTERN } from '../imei';

const ProductSchema = z.object({
  imei: z
    .string()
    .transform(normalizeImei)
    .pipe(z.string().regex(IMEI_OR_SERIAL_PATTERN, 'Enter a 15-digit IMEI or a 6-25 character serial number (letters and digits only)')),
  brand: z.string().min(2, 'Brand must be at least 2 characters'),
  model: z.string().min(2, 'Model must be at least 2 characters'),
  storage: z.string().min(2, 'Storage is required'),
  grade: z.string().min(1, 'Grade is required'),
  color: z.string().min(2, 'Color is required'),
  carrier: z.string().min(3, 'Carrier is required'),
  condition: z.string().min(3, 'Condition is required'),
  price: z.coerce.number().positive('Price must be a positive number'),
  battery: z.coerce.number().int().min(0).max(100, 'Battery must be between 0 and 100'),
  date: z.string().min(1, 'Date is required'),
});

const DATA_PATH = 'app-data/cellsmart-data';
const INVENTORY_COLLECTION = 'inventory';
const INVENTORY_HISTORY_COLLECTION = 'inventory_history';

/**
 * True when this IMEI/serial is already in stock (status Available).
 * A phone that was sold or deleted can be added again, e.g. when the store buys it back.
 */
export async function checkImeiExists(rawImei: string): Promise<boolean> {
  const imei = normalizeImei(rawImei);
  if (!isConfigured || !IMEI_OR_SERIAL_PATTERN.test(imei)) {
    return false;
  }
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const inventoryCollectionRef = collection(dataDocRef, INVENTORY_COLLECTION);
    const q = query(inventoryCollectionRef, where('imei', '==', imei));
    const snapshot = await getDocs(q);
    return snapshot.docs.some(d => d.data().status === 'Available');
  } catch (error) {
    console.error('Error checking IMEI:', error);
    return false; // Fail safe, assume not a duplicate on error
  }
}

export async function getInventory(): Promise<Product[]> {
  if (!isConfigured) {
    console.log('Firebase not configured, returning mock data.');
    return Promise.resolve(MOCK_PRODUCTS);
  }

  try {
    console.log('🔍 Fetching inventory from path:', DATA_PATH);
    const dataDocRef = doc(db, DATA_PATH);
    const inventoryCollectionRef = collection(dataDocRef, INVENTORY_COLLECTION);
    const snapshot = await getDocs(inventoryCollectionRef);
    
    console.log('📦 Found inventory items:', snapshot.docs.length);
    return snapshot.docs.map(doc => {
      const data = doc.data();
      return { 
        id: doc.id, 
        ...data,
        createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
        updatedAt: data.updatedAt?.toDate?.()?.toISOString() || new Date().toISOString(),
      } as Product
    });
  } catch (error) {
    console.error('Error fetching inventory:', error);
    return []; // never sample phones: they would look like real stock
  }
}

export async function addProduct(prevState: any, formData: FormData) {
  const validatedFields = ProductSchema.safeParse(Object.fromEntries(formData.entries()));

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }
  
  if (!isConfigured) {
    return { errors: { _form: ['Firebase is not configured.'] } };
  }

  const { imei } = validatedFields.data;
  const imeiExists = await checkImeiExists(imei);
  if (imeiExists) {
    return { errors: { imei: ['This IMEI/serial is already in stock.'] } };
  }


  try {
    const dataDocRef = doc(db, DATA_PATH);
    const inventoryCollectionRef = collection(dataDocRef, INVENTORY_COLLECTION);
    const newProduct = {
      ...validatedFields.data,
      status: 'Available',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }
    await addDoc(inventoryCollectionRef, newProduct);
    revalidatePath('/dashboard/inventory');
    return { success: true };
  } catch (error) {
    console.error('Error adding product:', error);
    return { errors: { _form: ['Failed to add product.'] } };
  }
}

export async function updateProduct(id: string, data: Partial<Product>) {
    if (!isConfigured) {
        console.log("Firebase not configured, cannot update.");
        return;
    }
    try {
        const dataDocRef = doc(db, DATA_PATH);
        const productRef = doc(collection(dataDocRef, INVENTORY_COLLECTION), id);
        await updateDoc(productRef, { ...data, updatedAt: serverTimestamp() });
        revalidatePath('/dashboard/inventory');
    } catch (error) {
        console.error('Error updating product:', error);
    }
}

/**
 * Deleting only tags the phone as Deleted, so it can be restored.
 * The status it had is kept, so a sold phone comes back as sold.
 */
export async function deleteProduct(product: Pick<Product, 'id'>): Promise<{ success: boolean; error?: string }> {
    if (!isConfigured) return { success: false, error: 'Firebase not configured.' };
    try {
        const productRef = doc(doc(db, DATA_PATH), `${INVENTORY_COLLECTION}/${product.id}`);
        await runTransaction(db, async transaction => {
            const snap = await transaction.get(productRef);
            if (!snap.exists()) throw new Error('Phone not found.');
            const status = snap.data().status;
            if (status === 'Deleted') return;
            transaction.update(productRef, {
                status: 'Deleted',
                statusBeforeDelete: status === 'Sold' ? 'Sold' : 'Available',
                updatedAt: serverTimestamp()
            });
        });
        revalidatePath('/dashboard/inventory');
        revalidatePath('/dashboard/catalog');
        return { success: true };
    } catch (error) {
        console.error('Error deleting product:', error);
        return { success: false, error: 'Failed to delete product.' };
    }
}

/** Phones deleted before statusBeforeDelete was saved: the last sale record tells if they were sold. */
async function statusFromHistory(id: string): Promise<'Available' | 'Sold'> {
    const historyRef = collection(doc(db, DATA_PATH), INVENTORY_HISTORY_COLLECTION);
    const snap = await getDocs(query(historyRef, where('id', '==', id)));
    const time = (d: any) => d.movedAt?.toMillis?.() ?? (Date.parse(d.movedAt) || 0);
    const last = snap.docs.map(d => d.data()).sort((a, b) => time(b) - time(a))[0];
    return last?.status === 'Sold' ? 'Sold' : 'Available';
}

/** Puts a deleted phone back the way it was: available or sold. */
export async function restoreProduct(id: string): Promise<{ success: boolean; status?: 'Available' | 'Sold'; error?: string }> {
    if (!isConfigured) return { success: false, error: 'Firebase not configured.' };
    try {
        const productRef = doc(doc(db, DATA_PATH), `${INVENTORY_COLLECTION}/${id}`);
        const snap = await getDoc(productRef);
        if (!snap.exists()) return { success: false, error: 'Phone not found.' };
        const phone = snap.data();
        if (phone.status !== 'Deleted') return { success: false, error: 'This phone is not deleted. Refresh the page.' };

        const status: 'Available' | 'Sold' = phone.statusBeforeDelete ?? await statusFromHistory(id);
        if (status === 'Available' && await checkImeiExists(phone.imei)) {
            return { success: false, error: `${phone.imei} was added to stock again, so this old record can't be restored.` };
        }
        await runTransaction(db, async transaction => {
            const current = await transaction.get(productRef);
            if (current.data()?.status !== 'Deleted') throw new Error('Phone is no longer deleted.');
            transaction.update(productRef, { status, statusBeforeDelete: deleteField(), updatedAt: serverTimestamp() });
        });
        revalidatePath('/dashboard/inventory');
        revalidatePath('/dashboard/catalog');
        return { success: true, status };
    } catch (error) {
        console.error('Error restoring product:', error);
        return { success: false, error: 'Failed to restore phone.' };
    }
}
