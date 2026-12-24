import { collection, doc, getDocs, query, where, type QueryConstraint } from 'firebase/firestore';
import { db, isConfigured } from '@/lib/firebase';
import type { CatalogProduct, Customer, Invoice, Payment, Product, Supplier } from '@/lib/types';
import { matchScore } from '@/lib/search-utils';

// Reads for the store API. Unlike the page actions, these throw when Firestore fails, so a
// failed read is never reported as "no customers" or answered with sample data.

export const DATA_PATH = 'app-data/cellsmart-data';
export const WALK_IN_CUSTOMER_ID = 'Aj0l1O2kJcvlF3J0uVMX';

/** A mistake in the request, safe to show to the caller. */
export class ApiError extends Error {}

export const toCents = (amount: unknown) => Math.round((Number(amount) || 0) * 100);
export const money = (amount: unknown) => toCents(amount) / 100;

export function dataDoc() {
  if (!isConfigured) throw new Error('Firebase is not configured.');
  return doc(db, DATA_PATH);
}

export async function readAll<T>(name: string, ...filters: QueryConstraint[]): Promise<T[]> {
  const snap = await getDocs(query(collection(dataDoc(), name), ...filters));
  return snap.docs.map(d => ({ ...d.data(), id: d.id }) as T);
}

export const readCustomers = () => readAll<Customer>('customers');
export const readSuppliers = () => readAll<Supplier>('suppliers');
export const readCatalog = () => readAll<CatalogProduct>('phone_catalog');
export const readInvoices = (...f: QueryConstraint[]) => readAll<Invoice>('invoices', ...f);
export const readPayments = (...f: QueryConstraint[]) => readAll<Payment>('payments', ...f);
export const readAvailablePhones = () => readAll<Product>('inventory', where('status', '==', 'Available'));

/** Stock records for these IMEIs, whatever their status. */
export async function readPhonesByImei(imeis: string[]): Promise<Product[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < imeis.length; i += 30) chunks.push(imeis.slice(i, i + 30));
  return (await Promise.all(chunks.map(c => readAll<Product>('inventory', where('imei', 'in', c))))).flat();
}

/** yyyy-MM-dd of a Firestore timestamp or date string. */
export function day(value: any): string {
  const date = value?.toDate ? value.toDate() : new Date(value ?? NaN);
  return isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** Best matches first; accents, case and phone formatting are ignored. */
export function search<T>(rows: T[], q: string | undefined, fields: (row: T) => Parameters<typeof matchScore>[1]): T[] {
  if (!q) return rows;
  return rows
    .map(row => ({ row, score: matchScore(q, fields(row)) }))
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(r => r.row);
}
