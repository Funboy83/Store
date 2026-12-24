/** The one customer record that sales without a named customer are saved under. */
export const WALK_IN_CUSTOMER_ID = 'Aj0l1O2kJcvlF3J0uVMX';

/** Repairs without a store customer were saved under the id "walk-in" instead of the walk-in customer. */
export function isWalkIn(customerId?: string): boolean {
  return !customerId || customerId === WALK_IN_CUSTOMER_ID || customerId === 'walk-in';
}
