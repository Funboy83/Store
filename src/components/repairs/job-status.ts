import type { JobStatus, RepairJob, RepairPaymentMethod } from '@/lib/types';
import { balanceDue } from '@/lib/repair-totals';
import { formatMoney } from '@/lib/utils';

/** Statuses a person picks. Paid and Cancelled have their own buttons. */
export const WORK_STATUSES: JobStatus[] = ['Pending', 'In Progress', 'Waiting for Parts', 'Ready for Pickup'];

export const statusVariant = {
  Pending: 'outline',
  'Waiting for Parts': 'warning',
  'In Progress': 'info',
  'Ready for Pickup': 'success',
  Completed: 'outline',
  Paid: 'secondary',
  Cancelled: 'danger',
} as const satisfies Record<JobStatus, string>;

/** The one button that moves a job forward from where it is. */
export const nextStep: Partial<Record<JobStatus, { label: string; status: JobStatus }>> = {
  Pending: { label: 'Start repair', status: 'In Progress' },
  'Waiting for Parts': { label: 'Parts arrived', status: 'In Progress' },
  'In Progress': { label: 'Mark ready', status: 'Ready for Pickup' },
};

export const PAYMENT_METHODS: { value: RepairPaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'credit_card', label: 'Card' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'venmo', label: 'Venmo' },
];

export const deviceName = (job: Pick<RepairJob, 'deviceMake' | 'deviceModel'>) =>
  job.deviceModel.toLowerCase().startsWith(job.deviceMake.toLowerCase()) ? job.deviceModel : `${job.deviceMake} ${job.deviceModel}`;

export function readyMessage(job: RepairJob): string {
  const due = balanceDue(job);
  return `Hi ${job.customerName}, your ${deviceName(job)} is ready for pickup.${due > 0 ? ` Amount due: ${formatMoney(due)}.` : ''} Repair #${job.jobId}. Thank you!`;
}
