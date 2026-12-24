import type { RepairJob } from './types';

type JobCosts = Pick<RepairJob, 'usedParts' | 'usedServices' | 'laborCost' | 'estimatedCost'>;

/**
 * What a repair costs the customer: parts at selling price plus services. A job with neither is
 * charged at its estimate, so a quick repair can't be invoiced for $0 by accident.
 */
export function repairTotals(job: JobCosts): { partsPrice: number; laborCost: number; totalAmount: number } {
  const cents = (n: number) => Math.round(n * 100) / 100;
  const partsPrice = cents((job.usedParts || []).reduce((sum, p) => sum + p.price * p.quantity, 0));
  const services = cents((job.usedServices || []).reduce((sum, s) => sum + s.total, 0));
  const laborCost = services || job.laborCost || (partsPrice === 0 ? job.estimatedCost || 0 : 0);
  return { partsPrice, laborCost, totalAmount: cents(partsPrice + laborCost) };
}

/** A repair can be paid once it is finished. */
export function canInvoiceJob(job: Pick<RepairJob, 'status'>): boolean {
  return job.status === 'Ready for Pickup' || job.status === 'Completed';
}
