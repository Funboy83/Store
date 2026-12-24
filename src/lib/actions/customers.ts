
'use server';

import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, query, orderBy, addDoc, serverTimestamp, doc, where, getDoc, updateDoc } from 'firebase/firestore';
import type { Customer, Invoice, InvoiceDetail, InvoiceItem, Payment } from '../types';
import { customerBalances } from '../customer-balance';
import { readInvoiceItems } from '../invoice-items';
import { digitsOnly } from '../search-utils';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';

const DATA_PATH = 'app-data/cellsmart-data';
const CUSTOMERS_COLLECTION = 'customers';
const INVOICES_COLLECTION = 'invoices';
const PAYMENTS_COLLECTION = 'payments';

const CustomerSchema = z.object({
  name: z.string().min(2, { message: "Name must be at least 2 characters." }),
  phone: z.string().min(10, { message: "Phone number must be at least 10 digits." }),
  email: z.string().email({ message: "Invalid email address." }).optional().or(z.literal('')),
  notes: z.string().optional(),
});

export async function getCustomers(): Promise<Customer[]> {
  if (!isConfigured) {
    return [];
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const customersCollectionRef = collection(dataDocRef, CUSTOMERS_COLLECTION);
    const invoicesCollectionRef = collection(dataDocRef, INVOICES_COLLECTION);
    
    const customersQuery = query(customersCollectionRef, orderBy('name'));
    
    // Fetch customers, invoices and payments in parallel
    const [customersSnapshot, invoicesSnapshot, paymentsSnapshot] = await Promise.all([
      getDocs(customersQuery),
      getDocs(invoicesCollectionRef),
      getDocs(collection(dataDocRef, PAYMENTS_COLLECTION))
    ]);
    const balances = customerBalances(
      invoicesSnapshot.docs.map(d => d.data() as Invoice),
      paymentsSnapshot.docs.map(d => d.data() as Payment)
    );
    
    const customerInvoiceData: Record<string, { totalInvoices: number, totalSpent: number }> = {};

    // Process invoices to calculate stats
    invoicesSnapshot.docs.forEach(doc => {
      const invoice = doc.data() as Invoice;
      if (invoice.status === 'Voided' || invoice.customerId === 'walk-in' || !invoice.customerId) return;

      if (!customerInvoiceData[invoice.customerId]) {
        customerInvoiceData[invoice.customerId] = { totalInvoices: 0, totalSpent: 0 };
      }
      customerInvoiceData[invoice.customerId].totalInvoices += 1;
      customerInvoiceData[invoice.customerId].totalSpent += invoice.total;
    });

    // Map stats to customers
    return customersSnapshot.docs.map(doc => {
      const data = doc.data();
      const createdAt = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      const stats = customerInvoiceData[doc.id] || { totalInvoices: 0, totalSpent: 0 };
      
      return { 
        id: doc.id,
        name: data.name,
        email: data.email,
        phone: data.phone,
        address: data.address,
        notes: data.notes,
        createdAt: createdAt,
        totalInvoices: stats.totalInvoices,
        totalSpent: stats.totalSpent,
        debt: balances.get(doc.id) || 0,
        status: data.status || 'active',
      } as Customer
    });
  } catch (error) {
    console.error('Error fetching customers:', error);
    return [];
  }
}

export async function addCustomer(prevState: any, formData: FormData) {
  const validatedFields = CustomerSchema.safeParse(Object.fromEntries(formData.entries()));

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }

  if (!isConfigured) {
    return { errors: { _form: ['Firebase is not configured.'] } };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const customersCollectionRef = collection(dataDocRef, CUSTOMERS_COLLECTION);
    await addDoc(customersCollectionRef, {
      ...validatedFields.data,
      debt: 0,
      status: 'active',
      customerType: 'retail', // Default customer type
      createdAt: serverTimestamp(),
    });
    revalidatePath('/dashboard/customers');
    revalidatePath('/dashboard/invoices/create');
    return { success: true };
  } catch (error) {
    console.error('Error adding customer:', error);
    return { errors: { _form: ['Failed to add customer.'] } };
  }
}

const QuickCustomerSchema = z.object({
  name: z.string().trim().min(2, { message: 'Name must be at least 2 characters.' }),
  phone: z.string().trim().optional().or(z.literal('')),
  email: z.string().trim().email({ message: 'Invalid email address.' }).optional().or(z.literal('')),
});

/**
 * Small "add customer" used from the pop-up on the Sell screen. Only the name is
 * required so a sale is never held up; returns the new customer so it can be
 * selected straight away.
 */
export async function quickAddCustomer(input: {
  name: string;
  phone?: string;
  email?: string;
}): Promise<{ success: true; customer: Customer } | { success: false; error: string }> {
  const parsed = QuickCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.errors.map(e => e.message).join(' ') };
  }
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    const { name, phone = '', email = '' } = parsed.data;
    const dataDocRef = doc(db, DATA_PATH);
    const ref = await addDoc(collection(dataDocRef, CUSTOMERS_COLLECTION), {
      name,
      phone,
      email,
      debt: 0,
      status: 'active',
      customerType: 'retail',
      createdAt: serverTimestamp(),
    });
    revalidatePath('/dashboard/customers');
    revalidatePath('/dashboard/invoices/create');
    return {
      success: true,
      customer: {
        id: ref.id,
        name,
        phone,
        email,
        createdAt: new Date().toISOString(),
        totalInvoices: 0,
        totalSpent: 0,
        debt: 0,
        status: 'active',
        customerType: 'retail',
      },
    };
  } catch (error) {
    console.error('Error adding customer:', error);
    return { success: false, error: 'Failed to add customer.' };
  }
}

export async function getCustomerDetails(id: string): Promise<{ customer: Customer; invoices: InvoiceDetail[] } | null> {
  if (!isConfigured) {
    return null;
  }
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const customerRef = doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${id}`);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      return null;
    }

    const customerData = customerSnap.data();
    const createdAt = customerData.createdAt?.toDate ? customerData.createdAt.toDate().toISOString() : new Date().toISOString();
    
    const customer: Customer = {
      id: customerSnap.id,
      ...customerData,
      createdAt,
      status: customerData.status || 'active',
      totalInvoices: 0, // Will be calculated next
      totalSpent: 0,   // Will be calculated next
      debt: 0, // Worked out from invoices and payments next
    } as Customer;

    const invoicesCollectionRef = collection(dataDocRef, INVOICES_COLLECTION);
    const invoicesQuery = query(invoicesCollectionRef, where('customerId', '==', id));
    const [invoicesSnapshot, paymentsSnapshot] = await Promise.all([
      getDocs(invoicesQuery),
      getDocs(query(collection(dataDocRef, PAYMENTS_COLLECTION), where('customerId', '==', id))),
    ]);
    customer.debt = customerBalances(
      invoicesSnapshot.docs.map(d => d.data() as Invoice),
      paymentsSnapshot.docs.map(d => d.data() as Payment)
    ).get(id) || 0;

    let totalSpent = 0;
    const invoicePromises = invoicesSnapshot.docs.map(async (doc) => {
        const invoiceData = doc.data() as Invoice;
        if (invoiceData.status !== 'Voided') totalSpent += invoiceData.total;

        const items = await readInvoiceItems(doc.ref, invoiceData);

        return {
          id: doc.id,
          ...invoiceData,
          createdAt: invoiceData.createdAt?.toDate ? invoiceData.createdAt.toDate().toISOString() : new Date().toISOString(),
          customer: customer,
          items: items,
        } as InvoiceDetail;
      });

    let invoices = await Promise.all(invoicePromises);
    invoices = invoices.filter(invoice => invoice.status !== 'Voided');

    // Sort in code instead of in the query to avoid needing a composite index
    invoices.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    customer.totalInvoices = invoices.length;
    customer.totalSpent = totalSpent;

    return { customer, invoices };
  } catch (error) {
    console.error('Error fetching customer details:', error);
    return null;
  }
}

/** Links repair jobs that have no customer to the customer with the same phone number. */
export async function linkUnlinkedRepairJobs(): Promise<{ success: boolean; linkedCount?: number; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const [customers, jobs] = await Promise.all([
      getDocs(collection(dataDocRef, CUSTOMERS_COLLECTION)),
      getDocs(collection(dataDocRef, 'repair-jobs')),
    ]);
    const customerByPhone = new Map<string, string>();
    customers.docs.forEach(c => {
      const phone = digitsOnly(c.data().phone);
      if (phone.length >= 7) customerByPhone.set(phone, c.id);
    });

    let linkedCount = 0;
    for (const job of jobs.docs) {
      const customerId = job.data().customerId ? undefined : customerByPhone.get(digitsOnly(job.data().customerPhone));
      if (!customerId) continue;
      await updateDoc(job.ref, { customerId });
      linkedCount++;
    }
    revalidatePath('/dashboard/repair-customers');
    return { success: true, linkedCount };
  } catch (error) {
    console.error('Error linking repair jobs:', error);
    return { success: false, error: 'Failed to link repair jobs to customers.' };
  }
}

/** Changes a customer's contact details. Only the name is required, as when adding one from a sale. */
export async function updateCustomer(
  id: string,
  input: { name: string; phone?: string; email?: string; address?: string; notes?: string }
): Promise<{ success: boolean; error?: string }> {
  const parsed = QuickCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.errors.map(e => e.message).join(' ') };
  }
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }
  try {
    const { name, phone = '', email = '' } = parsed.data;
    await updateDoc(doc(doc(db, DATA_PATH), `${CUSTOMERS_COLLECTION}/${id}`), {
      name,
      phone,
      email,
      address: (input.address || '').trim(),
      notes: (input.notes || '').trim(),
    });
    revalidatePath('/dashboard/customers');
    revalidatePath(`/dashboard/customers/${id}`);
    return { success: true };
  } catch (error) {
    console.error('Error updating customer:', error);
    return { success: false, error: 'Failed to save the customer.' };
  }
}
