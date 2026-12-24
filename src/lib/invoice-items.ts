import { collection, getDocs, type DocumentReference } from 'firebase/firestore';
import type { Invoice, InvoiceItem } from '@/lib/types';

/**
 * Lines of an invoice. Older exchanges saved them under "items", and repairs save them on the
 * invoice itself; without this those invoices look empty.
 */
export async function readInvoiceItems(invoiceRef: DocumentReference, data: Invoice): Promise<InvoiceItem[]> {
  let { docs } = await getDocs(collection(invoiceRef, 'invoice_items'));
  if (docs.length === 0) {
    const inline = (data as Invoice & { items?: InvoiceItem[] }).items;
    if (Array.isArray(inline)) return inline;
    docs = (await getDocs(collection(invoiceRef, 'items'))).docs;
  }
  return docs
    .map(d => {
      const { createdAt: _createdAt, ...item } = d.data();
      return { id: d.id, ...item } as InvoiceItem;
    })
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}
