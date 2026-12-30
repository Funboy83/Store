'use server';

import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, doc, query, where } from 'firebase/firestore';
import type { Product, Warranty } from '@/lib/types';
import { getWarrantiesForImei } from './warranties';
import { normalizeImei } from '@/lib/imei';

const DATA_PATH = 'app-data/cellsmart-data';

export type ImeiEvent = {
  kind: 'Received' | 'Sold' | 'Returned' | 'Voided' | 'Deleted' | 'Repair';
  at: string; // ISO date
  title: string;
  detail?: string;
  amount?: number;
  href?: string;
};

export type ImeiLookupResult = {
  imei: string;
  units: Product[]; // stock records for this IMEI (more than one if it was bought back)
  events: ImeiEvent[]; // newest first
  warranties: Warranty[]; // newest first
};

const toIso = (v: any): string => {
  if (!v) return '';
  if (typeof v?.toDate === 'function') return v.toDate().toISOString();
  const d = new Date(v);
  return isNaN(d.getTime()) ? '' : d.toISOString();
};

/** Everything the store knows about one IMEI/serial, like KiotViet's Serial/IMEI lookup. */
export async function lookupImei(raw: string): Promise<ImeiLookupResult | null> {
  const imei = normalizeImei(raw);
  if (!imei || !isConfigured) return null;

  const dataDocRef = doc(db, DATA_PATH);
  // Older records may have been typed with spaces; the normalized form is what new code saves.
  const variants = [...new Set([imei, raw.trim()])].filter(Boolean);

  const [unitSnap, historySnap, jobSnap, warranties] = await Promise.all([
    getDocs(query(collection(dataDocRef, 'inventory'), where('imei', 'in', variants))),
    getDocs(query(collection(dataDocRef, 'inventory_history'), where('imei', 'in', variants))),
    getDocs(query(collection(dataDocRef, 'repair-jobs'), where('imei', 'in', variants))),
    getWarrantiesForImei(variants),
  ]);

  const units = unitSnap.docs.map(d => {
    const data = d.data();
    return { id: d.id, ...data, createdAt: toIso(data.createdAt), updatedAt: toIso(data.updatedAt) } as Product;
  });

  const events: ImeiEvent[] = [];

  historySnap.docs.forEach(d => {
    const h = d.data();
    const at = toIso(h.movedAt) || toIso(h.createdAt);
    const name = [h.brand, h.model, h.storage, h.color].filter(Boolean).join(' ');
    switch (h.status) {
      case 'Received':
        events.push({
          kind: 'Received', at, amount: h.amount,
          title: `Received from ${h.supplierName || 'supplier'}`,
          detail: [name, h.receiptNumber].filter(Boolean).join(' · '),
          href: h.receiptId ? `/dashboard/inventory/receipts/${h.receiptId}` : undefined,
        });
        break;
      case 'Sold':
        events.push({
          kind: 'Sold', at, amount: h.amount,
          title: `Sold to ${h.customerName || 'customer'}`,
          detail: name,
          href: h.invoiceId ? `/dashboard/invoices/${h.invoiceId}` : undefined,
        });
        break;
      case 'Returned':
        events.push({
          kind: 'Returned', at, amount: h.amount,
          title: `Returned by ${h.customerName || 'customer'}`,
          detail: name,
          href: h.creditNoteId ? `/dashboard/credit-notes/${h.creditNoteId}` : (h.invoiceId ? `/dashboard/invoices/${h.invoiceId}` : undefined),
        });
        break;
      case 'Voided':
        events.push({
          kind: 'Voided', at, amount: h.amount,
          title: 'Sale voided, back in stock',
          detail: name,
          href: h.invoiceId ? `/dashboard/invoices/${h.invoiceId}` : undefined,
        });
        break;
      default:
        events.push({ kind: 'Deleted', at, title: String(h.status || 'Updated'), detail: name });
    }
  });

  // Units added before purchase receipts existed have no "Received" record: use their add date
  units.forEach(u => {
    if (!u.receiptId) {
      events.push({
        kind: 'Received', at: u.createdAt || toIso(u.date),
        title: 'Added to inventory',
        detail: [u.brand, u.model, u.storage, u.color].filter(Boolean).join(' '),
      });
    }
    if (u.status === 'Deleted') {
      events.push({ kind: 'Deleted', at: u.updatedAt, title: 'Deleted from inventory' });
    }
  });

  jobSnap.docs.forEach(d => {
    const j = d.data();
    events.push({
      kind: 'Repair',
      at: toIso(j.createdAt),
      title: `Repair job ${j.jobId || ''} (${j.status || 'open'})`.replace('  ', ' '),
      detail: [j.customerName, j.problemDescription].filter(Boolean).join(' · '),
      amount: j.totalAmount ?? j.estimatedCost,
      href: `/dashboard/jobs/${d.id}`,
    });
  });

  events.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  return { imei, units, events, warranties };
}
