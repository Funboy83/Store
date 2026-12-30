'use server';

import { revalidatePath } from 'next/cache';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, getDoc, doc, query, where, writeBatch, serverTimestamp } from 'firebase/firestore';
import type { CatalogProduct, PhoneReceipt, PhoneReceiptLine } from '@/lib/types';
import { normalizeImei, IMEI_OR_SERIAL_PATTERN } from '@/lib/imei';
import { catalogDisplayName, MAX_PHONES_PER_RECEIPT } from '@/lib/catalog-utils';

const DATA_PATH = 'app-data/cellsmart-data';
const CATALOG_COLLECTION = 'phone_catalog';
const RECEIPTS_COLLECTION = 'phone_receipts';
const INVENTORY_COLLECTION = 'inventory';
const INVENTORY_HISTORY_COLLECTION = 'inventory_history';
const SUPPLIERS_COLLECTION = 'suppliers';


function toReceipt(id: string, data: any): PhoneReceipt {
  return {
    id,
    receiptNumber: data.receiptNumber || id,
    supplierId: data.supplierId || undefined,
    supplierName: data.supplierName || '',
    date: data.date || '',
    reference: data.reference || '',
    notes: data.notes || '',
    lines: data.lines || [],
    totalQuantity: data.totalQuantity || 0,
    totalCost: data.totalCost || 0,
    createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
  };
}

export async function getPhoneReceipts(): Promise<PhoneReceipt[]> {
  if (!isConfigured) return [];
  try {
    const snap = await getDocs(collection(doc(db, DATA_PATH), RECEIPTS_COLLECTION));
    return snap.docs
      .map(d => toReceipt(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.error('Error fetching phone receipts:', error);
    return [];
  }
}

export async function getPhoneReceipt(id: string): Promise<PhoneReceipt | null> {
  if (!isConfigured) return null;
  try {
    const snap = await getDoc(doc(doc(db, DATA_PATH), `${RECEIPTS_COLLECTION}/${id}`));
    return snap.exists() ? toReceipt(snap.id, snap.data()) : null;
  } catch (error) {
    console.error('Error fetching phone receipt:', error);
    return null;
  }
}

async function nextReceiptNumber(): Promise<string> {
  const snap = await getDocs(collection(doc(db, DATA_PATH), RECEIPTS_COLLECTION));
  let max = 1000;
  snap.docs.forEach(d => {
    const n = parseInt(String(d.data().receiptNumber || '').replace('PN-', ''), 10);
    if (!isNaN(n) && n > max) max = n;
  });
  return `PN-${max + 1}`;
}

/** IMEIs from the list that are already in stock (status Available). */
async function findImeisInStock(imeis: string[]): Promise<string[]> {
  const inventoryRef = collection(doc(db, DATA_PATH), INVENTORY_COLLECTION);
  const found = new Set<string>();
  for (let i = 0; i < imeis.length; i += 30) {
    const chunk = imeis.slice(i, i + 30);
    const snap = await getDocs(query(inventoryRef, where('imei', 'in', chunk)));
    snap.docs.forEach(d => {
      if (d.data().status === 'Available') found.add(d.data().imei);
    });
  }
  return [...found];
}

export async function checkImeisInStock(rawImeis: string[]): Promise<string[]> {
  if (!isConfigured) return [];
  const imeis = [...new Set(rawImeis.map(normalizeImei).filter(Boolean))];
  if (imeis.length === 0) return [];
  try {
    return await findImeisInStock(imeis);
  } catch (error) {
    console.error('Error checking IMEIs:', error);
    return [];
  }
}

export type CreatePhoneReceiptInput = {
  supplierId?: string;
  supplierName?: string;
  date: string;
  reference?: string;
  notes?: string;
  lines: Array<{
    catalogId: string;
    imeis: string[];
    unitCost: number;
    price: number;
    grade: string;
    condition: string;
    battery: number;
  }>;
};

/**
 * Saves a purchase receipt and creates one stock unit per IMEI/serial,
 * like KiotViet's "Nhập hàng" for Serial/IMEI products.
 */
export async function createPhoneReceipt(
  input: CreatePhoneReceiptInput
): Promise<{ success: boolean; receiptId?: string; receiptNumber?: string; error?: string; imeiErrors?: string[] }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };

  const date = (input.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { success: false, error: 'Pick a receipt date.' };

  const lines = (input.lines || []).filter(l => l.catalogId);
  if (lines.length === 0) return { success: false, error: 'Add at least one product.' };

  // Validate IMEIs: format, duplicates inside the receipt
  const seen = new Set<string>();
  const imeiErrors: string[] = [];
  const cleanLines = lines.map(line => {
    const imeis = line.imeis.map(normalizeImei).filter(Boolean);
    for (const imei of imeis) {
      if (!IMEI_OR_SERIAL_PATTERN.test(imei)) imeiErrors.push(`${imei} is not a valid IMEI/serial.`);
      if (seen.has(imei)) imeiErrors.push(`${imei} is entered more than once.`);
      seen.add(imei);
    }
    return { ...line, imeis };
  });
  const emptyLine = cleanLines.find(l => l.imeis.length === 0);
  if (emptyLine) return { success: false, error: 'Every product line needs at least one IMEI/serial.' };
  for (const line of cleanLines) {
    if (!(line.unitCost >= 0) || !(line.price >= 0)) return { success: false, error: 'Cost and price must be 0 or more.' };
    if (!(line.battery >= 0 && line.battery <= 100)) return { success: false, error: 'Battery must be between 0 and 100.' };
  }
  if (imeiErrors.length) return { success: false, error: 'Fix the IMEI/serial numbers below.', imeiErrors };

  const allImeis = [...seen];
  if (allImeis.length > MAX_PHONES_PER_RECEIPT) {
    return { success: false, error: `A receipt can hold up to ${MAX_PHONES_PER_RECEIPT} phones. Split it into two receipts.` };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);

    const inStock = await findImeisInStock(allImeis);
    if (inStock.length) {
      return {
        success: false,
        error: 'Some phones are already in stock.',
        imeiErrors: inStock.map(i => `${i} is already in stock.`),
      };
    }

    // Load catalog products and supplier
    const catalogSnaps = await Promise.all(
      [...new Set(cleanLines.map(l => l.catalogId))].map(id => getDoc(doc(dataDocRef, `${CATALOG_COLLECTION}/${id}`)))
    );
    const catalog = new Map<string, CatalogProduct>();
    for (const snap of catalogSnaps) {
      if (!snap.exists()) return { success: false, error: 'A product on this receipt is no longer in the catalog.' };
      if (snap.data().deleted) {
        return { success: false, error: `${catalogDisplayName(snap.data() as CatalogProduct)} was deleted from the catalog. Restore it first.` };
      }
      catalog.set(snap.id, { id: snap.id, ...snap.data() } as CatalogProduct);
    }

    let supplierName = (input.supplierName || '').trim();
    if (input.supplierId) {
      const supplierSnap = await getDoc(doc(dataDocRef, `${SUPPLIERS_COLLECTION}/${input.supplierId}`));
      if (supplierSnap.exists()) supplierName = supplierSnap.data().name || supplierName;
    }
    if (!supplierName) return { success: false, error: 'Pick a supplier.' };

    const receiptNumber = await nextReceiptNumber();
    const receiptRef = doc(collection(dataDocRef, RECEIPTS_COLLECTION));
    const batch = writeBatch(db);

    const receiptLines: PhoneReceiptLine[] = cleanLines.map(line => {
      const product = catalog.get(line.catalogId)!;
      return {
        catalogId: line.catalogId,
        productName: catalogDisplayName(product),
        imeis: line.imeis,
        unitCost: line.unitCost,
        price: line.price,
        grade: line.grade || '',
        condition: line.condition || '',
        battery: line.battery,
      };
    });
    const totalQuantity = allImeis.length;
    const totalCost = receiptLines.reduce((sum, l) => sum + l.unitCost * l.imeis.length, 0);

    batch.set(receiptRef, {
      receiptNumber,
      supplierId: input.supplierId || null,
      supplierName,
      date,
      reference: (input.reference || '').trim(),
      notes: (input.notes || '').trim(),
      lines: receiptLines,
      totalQuantity,
      totalCost,
      createdAt: serverTimestamp(),
    });

    for (const line of receiptLines) {
      const product = catalog.get(line.catalogId)!;
      for (const imei of line.imeis) {
        const unit = {
          imei,
          brand: product.brand,
          model: product.model,
          storage: product.storage,
          color: product.color,
          carrier: product.carrier || '',
          price: line.price,
          grade: line.grade,
          condition: line.condition,
          battery: line.battery,
          date,
          status: 'Available' as const,
          catalogId: product.id,
          cost: line.unitCost,
          supplierId: input.supplierId || null,
          supplierName,
          receiptId: receiptRef.id,
          receiptNumber,
        };
        const unitRef = doc(collection(dataDocRef, INVENTORY_COLLECTION));
        batch.set(unitRef, { ...unit, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        batch.set(doc(collection(dataDocRef, INVENTORY_HISTORY_COLLECTION)), {
          ...unit,
          id: unitRef.id,
          status: 'Received',
          amount: line.unitCost,
          movedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/inventory/history');
    revalidatePath('/dashboard/inventory/receipts');
    revalidatePath('/dashboard/catalog');
    return { success: true, receiptId: receiptRef.id, receiptNumber };
  } catch (error) {
    console.error('Error saving phone receipt:', error);
    return { success: false, error: error instanceof Error ? `Failed to save receipt: ${error.message}` : 'Failed to save receipt.' };
  }
}
