import { getCustomers } from '@/lib/actions/customers';
import { matchScore } from '@/lib/search-utils';
import { Customer } from '@/lib/types';

/**
 * Get all customers for repair system - integrates with existing customer database
 */
export async function getRepairCustomers(): Promise<Customer[]> {
  return getCustomers();
}

/**
 * Search customers by name or phone for repair job creation
 */
export async function searchCustomersForRepair(query: string): Promise<Customer[]> {
  const customers = await getRepairCustomers();
  
  return customers
    .map(customer => ({ customer, score: matchScore(query, { name: customer.name, phone: customer.phone, extra: [customer.email] }) }))
    .filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(match => match.customer);
}

/**
 * Get customer by ID for repair system
 */
export async function getRepairCustomerById(id: string): Promise<Customer | null> {
  const customers = await getRepairCustomers();
  return customers.find(customer => customer.id === id) || null;
}

/**
 * Get customer by phone number (useful for repair intake)
 */
export async function getCustomerByPhone(phone: string): Promise<Customer | null> {
  const customers = await getRepairCustomers();
  // Normalize phone number for comparison (remove formatting)
  const normalizedPhone = phone.replace(/\D/g, '');
  return customers.find(customer => 
    customer.phone.replace(/\D/g, '') === normalizedPhone
  ) || null;
}

/**
 * Check if customer exists by phone (for new job creation)
 */
export async function customerExistsByPhone(phone: string): Promise<boolean> {
  const customer = await getCustomerByPhone(phone);
  return customer !== null;
}

/**
 * Get customer suggestions for autocomplete
 */
export async function getCustomerSuggestions(query: string, limit: number = 5): Promise<Customer[]> {
  if (query.length < 2) return [];
  
  const results = await searchCustomersForRepair(query);
  return results.slice(0, limit);
}

/**
 * Format customer for display in repair forms
 */
export function formatCustomerForDisplay(customer: Customer): {
  id: string;
  displayName: string;
  phone: string;
  email?: string;
} {
  return {
    id: customer.id,
    displayName: `${customer.name} (${customer.phone})`,
    phone: customer.phone,
    email: customer.email,
  };
}