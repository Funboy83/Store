'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, addDoc, doc, updateDoc, serverTimestamp, query, where } from 'firebase/firestore';
import type { CatalogProduct } from '@/lib/types';
import { normalizeUpc, normalizePartNumber, catalogDisplayName } from '@/lib/catalog-utils';

const DATA_PATH = 'app-data/cellsmart-data';
const CATALOG_COLLECTION = 'phone_catalog';
const INVENTORY_COLLECTION = 'inventory';

const CatalogSchema = z.object({
  brand: z.string().trim().min(1, 'Brand is required'),
  model: z.string().trim().min(1, 'Model is required'),
  storage: z.string().trim().min(1, 'Storage is required'),
  color: z.string().trim().min(1, 'Color is required'),
  carrier: z.string().trim().optional().default(''),
  upc: z.string().optional().default('')
    .transform(normalizeUpc)
    .refine(v => v === '' || /^\d{8,14}$/.test(v), 'UPC should be 8 to 14 digits'),
  partNumber: z.string().optional().default('')
    .transform(normalizePartNumber)
    .refine(v => v.length <= 40, 'Part number is too long'),
  price: z.coerce.number().min(0, 'Price must be 0 or more'),
  cost: z.coerce.number().min(0).optional(),
  warrantyMonths: z.coerce.number().int().min(0).max(120).optional(),
  notes: z.string().trim().optional().default(''),
});

export type CatalogFormState = {
  success?: boolean;
  id?: string; // set when a new product was added
  errors?: Partial<Record<keyof z.infer<typeof CatalogSchema> | '_form', string[]>>;
};

function parseForm(formData: FormData) {
  const raw = Object.fromEntries(formData.entries()) as Record<string, string>;
  // Empty optional number fields should be "not set", not 0
  for (const key of ['cost', 'warrantyMonths']) {
    if (raw[key] === '' || raw[key] === undefined) delete raw[key];
  }
  return CatalogSchema.safeParse(raw);
}

/**
 * UPC and part number must each belong to one catalog product, so a scan
 * always picks exactly one model. Returns field errors for any clash.
 */
async function findCodeClashes(
  catalogRef: ReturnType<typeof collection>,
  data: { upc: string; partNumber: string },
  selfId?: string
): Promise<CatalogFormState['errors'] | undefined> {
  const errors: NonNullable<CatalogFormState['errors']> = {};
  const checks: Array<['upc' | 'partNumber', string, string]> = [
    ['upc', data.upc, 'UPC'],
    ['partNumber', data.partNumber, 'Part number'],
  ];
  for (const [field, value, label] of checks) {
    if (!value) continue;
    const snap = await getDocs(query(catalogRef, where(field, '==', value)));
    const other = snap.docs.find(d => d.id !== selfId);
    if (other) {
      const o = other.data();
      errors[field] = [`${label} ${value} is already used by ${catalogDisplayName({
        brand: o.brand || '', model: o.model || '', storage: o.storage || '', color: o.color || '', carrier: o.carrier || '',
      })}${o.deleted ? ', which is deleted. Restore it in the Phone Catalog with Show deleted' : ''}.`];
    }
  }
  return Object.keys(errors).length ? errors : undefined;
}

export async function getCatalog(): Promise<CatalogProduct[]> {
  if (!isConfigured) return [];
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const [catalogSnap, stockSnap] = await Promise.all([
      getDocs(collection(dataDocRef, CATALOG_COLLECTION)),
      getDocs(query(collection(dataDocRef, INVENTORY_COLLECTION), where('status', '==', 'Available'))),
    ]);
    const inStock = new Map<string, number>();
    stockSnap.docs.forEach(d => {
      const catalogId = d.data().catalogId;
      if (catalogId) inStock.set(catalogId, (inStock.get(catalogId) || 0) + 1);
    });
    return catalogSnap.docs
      .map(d => {
        const data = d.data();
        return {
          id: d.id,
          brand: data.brand || '',
          model: data.model || '',
          storage: data.storage || '',
          color: data.color || '',
          carrier: data.carrier || '',
          upc: data.upc || '',
          partNumber: data.partNumber || '',
          price: Number(data.price) || 0,
          cost: data.cost ?? undefined,
          warrantyMonths: data.warrantyMonths ?? undefined,
          notes: data.notes || '',
          active: data.active !== false && data.deleted !== true,
          deleted: data.deleted === true,
          inStock: inStock.get(d.id) || 0,
          createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
          updatedAt: data.updatedAt?.toDate?.()?.toISOString() || new Date().toISOString(),
        } as CatalogProduct;
      })
      .sort((a, b) => `${a.brand} ${a.model} ${a.storage} ${a.color}`.localeCompare(`${b.brand} ${b.model} ${b.storage} ${b.color}`));
  } catch (error) {
    console.error('Error fetching phone catalog:', error);
    return [];
  }
}

export async function addCatalogProduct(_prev: CatalogFormState, formData: FormData): Promise<CatalogFormState> {
  const parsed = parseForm(formData);
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (!isConfigured) return { errors: { _form: ['Firebase is not configured.'] } };

  const data = parsed.data;
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const catalogRef = collection(dataDocRef, CATALOG_COLLECTION);
    // Don't allow the same brand/model/storage/color/carrier twice
    const existing = await getDocs(query(catalogRef, where('model', '==', data.model)));
    const duplicate = existing.docs.find(d => {
      const e = d.data();
      return [e.brand, e.storage, e.color, e.carrier || ''].join('|').toLowerCase() ===
        [data.brand, data.storage, data.color, data.carrier].join('|').toLowerCase();
    });
    if (duplicate) {
      return { errors: { _form: [duplicate.data().deleted
        ? 'This product was deleted before. Restore it in the Phone Catalog with Show deleted.'
        : 'This product (same brand, model, storage, color and carrier) is already in the catalog.'] } };
    }
    const clashes = await findCodeClashes(catalogRef, data);
    if (clashes) return { errors: clashes };
    const created = await addDoc(catalogRef, {
      ...data,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    revalidatePath('/dashboard/catalog');
    revalidatePath('/dashboard/inventory/receive');
    return { success: true, id: created.id };
  } catch (error) {
    console.error('Error adding catalog product:', error);
    return { errors: { _form: ['Failed to add product.'] } };
  }
}

export async function updateCatalogProduct(id: string, _prev: CatalogFormState, formData: FormData): Promise<CatalogFormState> {
  const parsed = parseForm(formData);
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (!isConfigured) return { errors: { _form: ['Firebase is not configured.'] } };
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const clashes = await findCodeClashes(collection(dataDocRef, CATALOG_COLLECTION), parsed.data, id);
    if (clashes) return { errors: clashes };
    const ref = doc(dataDocRef, `${CATALOG_COLLECTION}/${id}`);
    await updateDoc(ref, { ...parsed.data, updatedAt: serverTimestamp() });
    revalidatePath('/dashboard/catalog');
    revalidatePath('/dashboard/inventory/receive');
    return { success: true };
  } catch (error) {
    console.error('Error updating catalog product:', error);
    return { errors: { _form: ['Failed to update product.'] } };
  }
}

export async function setCatalogProductActive(id: string, active: boolean): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };
  try {
    const ref = doc(doc(db, DATA_PATH), `${CATALOG_COLLECTION}/${id}`);
    await updateDoc(ref, { active, updatedAt: serverTimestamp() });
    revalidatePath('/dashboard/catalog');
    revalidatePath('/dashboard/inventory/receive');
    return { success: true };
  } catch (error) {
    console.error('Error updating catalog product:', error);
    return { success: false, error: 'Failed to update product.' };
  }
}

/**
 * Deleting only tags the model, so nothing is lost and it can be restored.
 * Its phones stay in stock and can still be sold.
 */
export async function setCatalogProductDeleted(id: string, deleted: boolean): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };
  try {
    const ref = doc(doc(db, DATA_PATH), `${CATALOG_COLLECTION}/${id}`);
    await updateDoc(ref, { deleted, deletedAt: deleted ? serverTimestamp() : null, updatedAt: serverTimestamp() });
    revalidatePath('/dashboard/catalog');
    revalidatePath('/dashboard/inventory/receive');
    return { success: true };
  } catch (error) {
    console.error('Error deleting or restoring catalog product:', error);
    return { success: false, error: deleted ? 'Failed to delete model.' : 'Failed to restore model.' };
  }
}
