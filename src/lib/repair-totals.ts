import type { RepairJob } from './types';

type JobCosts = Pick<RepairJob, 'usedParts' | 'usedServices' | 'laborCost' | 'estimatedCost'>;

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What a repair costs the customer. Services typed on the job are charged as typed, plus parts.
 * Without services the quoted price is the whole price: parts are part of it, not instead of it.
 */
export function repairTotals(job: JobCosts): { partsPrice: number; laborCost: number; totalAmount: number } {
  const partsPrice = cents((job.usedParts || []).reduce((sum, p) => sum + p.price * p.quantity, 0));
  const services = cents((job.usedServices || []).reduce((sum, s) => sum + s.total, 0));
  const laborCost = services || job.laborCost || Math.max(0, cents((job.estimatedCost || 0) - partsPrice));
  return { partsPrice, laborCost, totalAmount: cents(partsPrice + laborCost) };
}

/** The same lines for a price agreed at the counter; `adjustment` is what makes them add up to it. */
export function finalPriceLines(job: JobCosts, finalPrice: number) {
  const { partsPrice, laborCost } = repairTotals(job);
  const totalAmount = cents(finalPrice);
  // Without services, labor is simply whatever the parts don't cover
  if (!job.usedServices?.length && totalAmount >= partsPrice) {
    return { partsPrice, laborCost: cents(totalAmount - partsPrice), adjustment: 0, totalAmount };
  }
  return { partsPrice, laborCost, adjustment: cents(totalAmount - partsPrice - laborCost), totalAmount };
}

/** Deposit money the store is holding for this job. */
export function depositTotal(job: Pick<RepairJob, 'deposits'>): number {
  return cents((job.deposits || []).reduce((sum, d) => sum + d.amount, 0));
}

/** What is left to pay at pickup. */
export function balanceDue(job: JobCosts & Pick<RepairJob, 'deposits'>): number {
  return cents(repairTotals(job).totalAmount - depositTotal(job));
}

/** Still in the shop: not paid and not cancelled. */
export function isOpenJob(job: Pick<RepairJob, 'status' | 'isPaid'>): boolean {
  return !job.isPaid && job.status !== 'Paid' && job.status !== 'Cancelled';
}

export const canInvoiceJob = isOpenJob;
