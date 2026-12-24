import type { InvoiceItem } from './types';

/**
 * What the customer really paid for one line: its price with the invoice's discount and tax spread
 * over every line. On an invoice without either it is just the line total.
 */
export function refundValue(invoice: { items: InvoiceItem[]; total: number }, item: InvoiceItem): number {
  const subtotal = invoice.items.reduce((sum, i) => sum + i.total, 0);
  if (subtotal <= 0) return 0;
  return Math.round((item.total / subtotal) * invoice.total * 100) / 100;
}
