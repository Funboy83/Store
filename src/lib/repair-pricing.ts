import type { RepairJob } from './types';
import { foldText } from './search-utils';
import { repairTotals } from './repair-totals';

/** Ready-made problems on the check-in form. */
export const COMMON_PROBLEMS = [
  'Screen replacement',
  'Battery replacement',
  'Charging port',
  'Back glass',
  'Camera',
  'Speaker / mic',
  'Water damage',
  'No power',
];

const BRAND_HINTS: [RegExp, string][] = [
  [/^(iphone|ipad|ipod|macbook|apple|ip\s?\d)/, 'Apple'],
  [/^(galaxy|samsung|sm-)/, 'Samsung'],
  [/^(pixel|google)/, 'Google'],
  [/^(moto|motorola)/, 'Motorola'],
];

/** The make for a model typed on its own, such as "iPhone 15 Pro". */
export function guessMake(model: string): string | undefined {
  const text = foldText(model);
  return BRAND_HINTS.find(([pattern]) => pattern.test(text))?.[1];
}

/** "Apple iPhone 15 Pro", "iphone 15pro" and "IP 15 Pro" are the same phone. */
export function modelKey(make: string, model: string): string {
  const brand = foldText(make).replace(/[^a-z0-9]/g, '');
  let key = foldText(model).replace(/[^a-z0-9+]/g, '');
  if (brand && key.startsWith(brand)) key = key.slice(brand.length);
  return key.replace(/^ip(?=\d)/, 'iphone');
}

const problemsKey = (problems: string[]) => problems.map(foldText).sort().join('|');

export type PastPrice = { model: string; problems: string; price: number; jobId: string; at: string };

/** Prices from past jobs, newest first. Jobs with a free-text problem can't be compared and are left out. */
export function priceHistory(jobs: RepairJob[]): PastPrice[] {
  return jobs
    .filter(job => job.status !== 'Cancelled')
    .map(job => {
      const problems = job.problems?.length ? job.problems : knownProblems(job.problemDescription);
      const price = job.totalAmount ?? repairTotals(job).totalAmount;
      return { model: modelKey(job.deviceMake, job.deviceModel), problems: problemsKey(problems), price, jobId: job.jobId, at: job.createdAt };
    })
    .filter(p => p.model && p.problems && p.price > 0)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Older jobs only have text; it counts when it is nothing but ready-made problems. */
function knownProblems(description: string): string[] {
  const parts = (description || '').split(',').map(foldText).filter(Boolean);
  const known = COMMON_PROBLEMS.filter(p => parts.includes(foldText(p)));
  return known.length === parts.length ? known : [];
}

/** The last price for this model and these problems, or the sum of each problem's own last price. */
export function usualPrice(history: PastPrice[], make: string, model: string, problems: string[]): { price: number; note: string } | null {
  const key = modelKey(make, model);
  if (!key || problems.length === 0) return null;
  const last = (wanted: string[]) => history.find(p => p.model === key && p.problems === problemsKey(wanted));
  const exact = last(problems);
  if (exact) return { price: exact.price, note: `Last price for this repair, job ${exact.jobId}` };
  const each = problems.map(p => last([p]));
  if (problems.length > 1 && each.every(Boolean)) {
    return { price: Math.round(each.reduce((sum, p) => sum + p!.price, 0) * 100) / 100, note: 'Your last prices added together' };
  }
  return null;
}
