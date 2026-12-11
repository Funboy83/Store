import type { Warranty } from './types';

export const EXPIRING_SOON_DAYS = 30;

/** Adds whole months to a yyyy-MM-dd date, clamping to the end of shorter months. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export type WarrantyState = 'Active' | 'Expiring soon' | 'Expired' | 'Void';

export function warrantyState(w: Pick<Warranty, 'status' | 'endDate'>, today = todayIso()): WarrantyState {
  if (w.status === 'void') return 'Void';
  if (w.endDate < today) return 'Expired';
  const soon = new Date(today + 'T00:00:00Z');
  soon.setUTCDate(soon.getUTCDate() + EXPIRING_SOON_DAYS);
  return w.endDate <= soon.toISOString().slice(0, 10) ? 'Expiring soon' : 'Active';
}

export function daysLeft(endDate: string, today = todayIso()): number {
  return Math.round((Date.parse(endDate + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
}
