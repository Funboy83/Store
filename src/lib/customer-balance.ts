import type { Invoice, Payment } from '@/lib/types';

const toCents = (amount: number) => Math.round((Number(amount) || 0) * 100);

/** What is still owed on one invoice. */
export function openCents(invoice: Pick<Invoice, 'status' | 'total' | 'amountPaid'>): number {
  if (!['Unpaid', 'Partial', 'Overdue'].includes(invoice.status)) return 0;
  return Math.max(0, toCents(invoice.total) - toCents(invoice.amountPaid));
}

/** Money the customer has with the store: store-credit refunds and payments above what was due. */
function creditCents(payment: Payment): number {
  if (payment.type === 'refund') {
    return payment.tenderDetails?.some(t => t.method === 'StoreCredit') ? Math.abs(toCents(payment.amountPaid)) : 0;
  }
  return toCents(payment.unappliedAmount || 0);
}

/**
 * What each customer owes, worked out from their invoices and payments, so it can never
 * disagree with the invoices themselves. Negative means the store owes the customer.
 */
export function customerBalances(invoices: Invoice[], payments: Payment[]): Map<string, number> {
  const cents = new Map<string, number>();
  const add = (customerId: string | undefined, amount: number) => {
    if (customerId && amount !== 0) cents.set(customerId, (cents.get(customerId) || 0) + amount);
  };
  invoices.forEach(invoice => add(invoice.customerId, openCents(invoice)));
  payments.forEach(payment => add(payment.customerId, -creditCents(payment)));
  return new Map([...cents].map(([id, amount]) => [id, amount / 100]));
}
