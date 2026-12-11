
'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, addDoc, doc, updateDoc, deleteDoc, writeBatch, serverTimestamp, query, where, getDoc, limit } from 'firebase/firestore';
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
    snapshot.docs.forEach((doc, index) => {
      console.log(`📱 Item ${index + 1}:`, doc.id, doc.data().brand, doc.data().model, doc.data().imei);
    });
    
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
    return MOCK_PRODUCTS;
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

export async function deleteProduct(product: Product) {
    if (!isConfigured) {
        console.log("Firebase not configured, cannot delete.");
        return { success: false, error: 'Firebase not configured.' };
    }
    try {
        const dataDocRef = doc(db, DATA_PATH);
        const productRef = doc(dataDocRef, `${INVENTORY_COLLECTION}/${product.id}`);
        
        await updateDoc(productRef, {
            status: 'Deleted',
            updatedAt: serverTimestamp()
        });

        revalidatePath('/dashboard/inventory');
        return { success: true };
    } catch (error) {
        console.error('Error deleting product:', error);
        return { success: false, error: 'Failed to delete product.' };
    }
}
