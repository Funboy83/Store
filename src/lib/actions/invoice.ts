


'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db, isConfigured } from '@/lib/firebase';
import { collection, getDocs, query, orderBy, limit, addDoc, serverTimestamp, writeBatch, doc, getDoc, collectionGroup, deleteDoc, where, updateDoc, increment, DocumentReference, WriteBatch } from 'firebase/firestore';
import { summarizeInvoice } from '@/ai/flows/invoice-summary';
import type { Invoice, InvoiceItem, Product, Customer, InvoiceDetail, InvoiceHistory, EditHistoryEntry, Payment, TenderDetail, ProductHistory } from '@/lib/types';
import { getInventory } from './inventory';
import { _createPaymentWithinTransaction } from './payment';
import { imeiFromInvoiceItem } from '../imei';
import { addMonths, dateOrToday } from '../warranty-utils';
import { WALK_IN_CUSTOMER_ID, isWalkIn } from '../walk-in';
import { readInvoiceItems } from '../invoice-items';
import { isSerializedItem, serializedItemsError, stockIdOf } from '../sale-lines';

const InvoiceSummarySchema = z.object({
  items: z.array(z.object({
    productName: z.string(),
    description: z.string().optional(),
    quantity: z.number(),
    unitPrice: z.number(),
  }))
});

export async function getInvoiceSummary(items: InvoiceItem[]): Promise<{ summary?: string; error?: string }> {
  try {
    const parsedItems = InvoiceSummarySchema.safeParse({ items });
    if (!parsedItems.success) {
      return { error: 'Invalid item format.' };
    }

    const itemsString = parsedItems.data.items
      .map(item => `${item.quantity} x ${item.productName} (${item.description || 'Custom Item'}) @ $${item.unitPrice.toFixed(2)}`)
      .join('\n');
    
    const result = await summarizeInvoice({ invoiceItems: itemsString });
    return { summary: result.summary };
  } catch (error) {
    console.error('Error getting invoice summary:', error);
    return { error: 'Failed to generate summary.' };
  }
}

const DATA_PATH = 'app-data/cellsmart-data';
const INVOICES_COLLECTION = 'invoices';
const INVENTORY_COLLECTION = 'inventory';
const INVENTORY_HISTORY_COLLECTION = 'inventory_history';
const CATALOG_COLLECTION = 'phone_catalog';
const WARRANTIES_COLLECTION = 'warranties';
const CUSTOMERS_COLLECTION = 'customers';
const PAYMENTS_COLLECTION = 'payments';


function walkInCustomer(saved: Customer | undefined, name?: string): Customer {
  return {
    email: '',
    phone: '',
    createdAt: new Date().toISOString(),
    totalInvoices: 0,
    totalSpent: 0,
    debt: 0,
    status: 'active',
    ...saved,
    id: WALK_IN_CUSTOMER_ID,
    name: name || 'Walk-In Customer',
  };
}

export async function getInvoices(): Promise<InvoiceDetail[]> {
  if (!isConfigured) {
    return [];
  }
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const invoicesCollectionRef = collection(dataDocRef, INVOICES_COLLECTION);
    const customersCollectionRef = collection(dataDocRef, CUSTOMERS_COLLECTION);

    const [invoiceSnapshot, customersSnapshot] = await Promise.all([
        getDocs(query(invoicesCollectionRef, where('status', '!=', 'Voided'))),
        getDocs(customersCollectionRef),
    ]);

    const customerMap = new Map<string, Customer>();
    customersSnapshot.docs.forEach(docSnap => {
      const data = docSnap.data();
      customerMap.set(docSnap.id, {
        id: docSnap.id,
        name: data.name,
        email: data.email,
        phone: data.phone,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
        totalInvoices: 0,
        totalSpent: 0,
        debt: data.debt || 0,
      } as Customer);
    });

    // Fetch all subcollections in parallel using Promise.all
    const invoicePromises = invoiceSnapshot.docs.map(async (invoiceDoc) => {
      const invoiceData = invoiceDoc.data() as Invoice;
      const createdAt = invoiceData.createdAt?.toDate ? invoiceData.createdAt.toDate().toISOString() : new Date().toISOString();

      // Fetch items and history in parallel
      const [items, historySnapshot] = await Promise.all([
        readInvoiceItems(invoiceDoc.ref, invoiceData),
        getDocs(collection(invoiceDoc.ref, 'edit_history'))
      ]);

      const isEdited = historySnapshot.size > 1;

      let customer: Customer | undefined;
      if (isWalkIn(invoiceData.customerId)) {
        customer = walkInCustomer(customerMap.get(WALK_IN_CUSTOMER_ID), invoiceData.customerName);
      } else {
        customer = customerMap.get(invoiceData.customerId);
      }
      
      if (customer) {
        const invoiceBase = { ...invoiceData, id: invoiceDoc.id, createdAt } as Invoice;
        return {
          ...invoiceBase,
          customer,
          items,
          isEdited
        } as InvoiceDetail;
      }
      return null;
    });

    // Wait for all invoice processing to complete
    const invoiceResults = await Promise.all(invoicePromises);
    const invoiceDetails = invoiceResults.filter((invoice): invoice is InvoiceDetail => invoice !== null);
    
    const statusOrder = ['Unpaid', 'Partial', 'Paid', 'Draft', 'Overdue'];
    invoiceDetails.sort((a, b) => {
        const statusA = a.status || 'Paid';
        const statusB = b.status || 'Paid';
        const indexA = statusOrder.indexOf(statusA);
        const indexB = statusOrder.indexOf(statusB);
        if (indexA !== indexB) {
            return indexA - indexB;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return invoiceDetails;
  } catch (error) {
      console.error('Error fetching invoices:', error);
      return [];
  }
}

export async function getInvoiceById(id: string): Promise<InvoiceDetail | null> {
    if (!isConfigured) {
        return null;
    }
    try {
        const dataDocRef = doc(db, DATA_PATH);
        const invoiceRef = doc(dataDocRef, `${INVOICES_COLLECTION}/${id}`);
        const invoiceSnap = await getDoc(invoiceRef);

        if (!invoiceSnap.exists()) {
            return null;
        }

        const invoiceData = invoiceSnap.data() as Invoice;
        const createdAt = invoiceData.createdAt?.toDate ? invoiceData.createdAt.toDate().toISOString() : new Date().toISOString();

        const items = await readInvoiceItems(invoiceSnap.ref, invoiceData);

        const walkIn = isWalkIn(invoiceData.customerId);
        const customerRef = doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${walkIn ? WALK_IN_CUSTOMER_ID : invoiceData.customerId}`);
        const customerSnap = await getDoc(customerRef);
        
        if (!customerSnap.exists() && !walkIn) {
            throw new Error(`Customer with ID ${invoiceData.customerId} not found for invoice ${id}`);
        }
        const customerData = customerSnap.data();
        let customer = { 
            ...customerData,
            id: customerSnap.id,
            createdAt: customerData?.createdAt?.toDate ? customerData.createdAt.toDate().toISOString() : new Date().toISOString(),
         } as Customer;
        if (walkIn) customer = walkInCustomer(customer, invoiceData.customerName);

        // Fetch related payments
        let payments: Payment[] = [];
        if (invoiceData.paymentIds && invoiceData.paymentIds.length > 0) {
            const paymentPromises = invoiceData.paymentIds.map(pid => 
                getDoc(doc(dataDocRef, `${PAYMENTS_COLLECTION}/${pid}`))
            );
            const paymentDocs = await Promise.all(paymentPromises);
            payments = paymentDocs
                .filter(doc => doc.exists())
                .map(docSnap => {
                    const data = docSnap.data();
                    const paymentDate = data.paymentDate?.toDate ? data.paymentDate.toDate().toISOString() : new Date().toISOString();
                    return { id: docSnap.id, ...data, paymentDate } as Payment;
                });
        }


        return {
            ...invoiceData,
            id: invoiceSnap.id,
            createdAt,
            customer,
            items,
            payments,
        } as InvoiceDetail;

    } catch (error) {
        console.error('Error fetching invoice by ID:', error);
        return null;
    }
}

export async function getLatestInvoiceNumber(): Promise<string> {
  if (!isConfigured) {
    return 'SALE-1000';
  }
  try {
    const dataDocRef = doc(db, DATA_PATH);
    const invoicesCollectionRef = collection(dataDocRef, INVOICES_COLLECTION);
    const snapshot = await getDocs(invoicesCollectionRef);

    if (snapshot.empty) {
      return 'SALE-1000';
    }

    let maxNumber = 999;
    snapshot.docs.forEach(doc => {
      const invoiceNumberStr = doc.data().invoiceNumber;
      if (invoiceNumberStr && invoiceNumberStr.startsWith('SALE-')) {
        // Extract number from SALE-XXX format
        const numberPart = invoiceNumberStr.replace('SALE-', '');
        const currentNumber = parseInt(numberPart, 10);
        if (!isNaN(currentNumber) && currentNumber > maxNumber) {
          maxNumber = currentNumber;
        }
      }
    });

    return `SALE-${maxNumber + 1}`;
  } catch (error) {
    console.error('Error fetching latest invoice number:', error);
    return 'SALE-1000'; // Fallback in case of error
  }
}

interface CreateInvoicePayload {
  invoiceData: Omit<Invoice, 'id' | 'createdAt'>;
  items: InvoiceItem[];
  customer: Customer;
}

/**
 * Reads every phone about to be sold, and refuses any that is not in stock.
 * Returns the phones by stock id, and the warranty months of each catalog product.
 */
async function readPhonesForSale(items: InvoiceItem[]) {
  const problem = serializedItemsError(items);
  if (problem) throw new Error(problem);

  const dataDocRef = doc(db, DATA_PATH);
  const phoneItems = items.filter(item => !item.isCustom && stockIdOf(item));
  const phoneSnaps = await Promise.all(
    phoneItems.map(item => getDoc(doc(dataDocRef, `${INVENTORY_COLLECTION}/${stockIdOf(item)}`)))
  );
  const products = new Map<string, Product>();
  phoneSnaps.forEach((snap, i) => {
    const item = phoneItems[i];
    const label = imeiFromInvoiceItem(item) || item.productName;
    if (!snap.exists()) {
      throw new Error(`${label} is not in inventory.`);
    }
    const product = { ...snap.data(), id: snap.id } as Product;
    if (product.status !== 'Available') {
      throw new Error(`${item.productName} (${product.imei}) is already ${product.status.toLowerCase()} and can't be sold again.`);
    }
    // Checked again here because an item without inventoryId or a readable IMEI only shows it is a phone now
    if (Number(item.quantity) !== 1) {
      throw new Error(`${item.productName} (${product.imei}) is tracked by IMEI/serial, so its quantity can't be changed.`);
    }
    products.set(product.id, product);
  });

  // Warranty months come from each phone's catalog product
  const catalogIds = [...new Set([...products.values()].map(p => p.catalogId).filter(Boolean) as string[])];
  const catalogSnaps = await Promise.all(catalogIds.map(id => getDoc(doc(dataDocRef, `${CATALOG_COLLECTION}/${id}`))));
  const warrantyMonths = new Map<string, number>();
  catalogSnaps.forEach(snap => {
    if (snap.exists()) warrantyMonths.set(snap.id, Number(snap.data().warrantyMonths) || 0);
  });
  return { products, warrantyMonths };
}

interface PhoneSale {
  product: Product;
  amount: number;
  months: number;
  customer: Pick<Customer, 'id' | 'phone'>;
  customerName: string;
  invoiceId: string;
  invoiceNumber: string;
  issueDate?: string;
}

/** Marks one phone as sold, with its history record and warranty ticket. Does NOT commit the batch. */
function writePhoneSale(batch: WriteBatch, sale: PhoneSale) {
  const { product, amount, months, customer, customerName, invoiceId, invoiceNumber, issueDate } = sale;
  const dataDocRef = doc(db, DATA_PATH);

  // Update inventory item status to 'Sold' instead of deleting it
  batch.update(doc(dataDocRef, `${INVENTORY_COLLECTION}/${product.id}`), {
    status: 'Sold',
    updatedAt: serverTimestamp()
  });

  // History record keeps the full phone details at the time of sale
  const { createdAt: _c, updatedAt: _u, ...productDetails } = product as any;
  batch.set(doc(collection(dataDocRef, INVENTORY_HISTORY_COLLECTION)), {
    ...productDetails,
    id: product.id,
    imei: product.imei,
    status: 'Sold' as const,
    amount,
    movedAt: serverTimestamp(),
    customerId: customer.id,
    customerName,
    invoiceId,
  });

  // Warranty ticket for this phone
  if (months > 0) {
    const saleDate = dateOrToday(issueDate);
    batch.set(doc(collection(dataDocRef, WARRANTIES_COLLECTION)), {
      imei: product.imei,
      inventoryId: product.id,
      catalogId: product.catalogId,
      productName: [product.brand, product.model, product.storage, product.color].filter(Boolean).join(' '),
      customerId: customer.id,
      customerName,
      customerPhone: customer.phone || '',
      invoiceId,
      invoiceNumber,
      months,
      startDate: saleDate,
      endDate: addMonths(saleDate, months),
      status: 'active',
      createdAt: serverTimestamp(),
    });
  }
}

/**
 * Internal helper to create an invoice and its items within a Firestore transaction/batch.
 * This is the "Master Chef" function. It does NOT commit the batch.
 * @returns The DocumentReference of the new invoice.
 */
export async function _createInvoiceWithItems(
  batch: WriteBatch,
  payload: CreateInvoicePayload
): Promise<DocumentReference> {
  const { invoiceData, items, customer } = payload;
  
  const invoiceRef = doc(collection(doc(db, DATA_PATH), INVOICES_COLLECTION));

  const finalInvoiceData = { ...invoiceData, createdAt: serverTimestamp() };
  batch.set(invoiceRef, finalInvoiceData);

  const { products, warrantyMonths } = await readPhonesForSale(items);

  for (const [position, item] of items.entries()) {
    const product = item.isCustom ? undefined : products.get(stockIdOf(item));
    const itemRef = doc(collection(invoiceRef, 'invoice_items'));
    batch.set(itemRef, {
      ...item,
      position,
      inventoryId: product ? product.id : null,
      ...(product ? { imei: product.imei } : {}),
    });

    if (product) {
      writePhoneSale(batch, {
        product,
        amount: item.total,
        months: product.catalogId ? warrantyMonths.get(product.catalogId) || 0 : 0,
        customer,
        customerName: invoiceData.customerName || customer.name,
        invoiceId: invoiceRef.id,
        invoiceNumber: invoiceData.invoiceNumber || '',
        issueDate: invoiceData.issueDate,
      });
    }
  }

  // Create initial edit history
  const historyRef = doc(collection(invoiceRef, 'edit_history'));
  batch.set(historyRef, {
    timestamp: serverTimestamp(),
    user: 'admin_user', // Hardcoded user
    changes: { initialCreation: { from: null, to: `Invoice Created (Total: ${invoiceData.total.toFixed(2)})` } }
  });

  return invoiceRef;
}


interface SendInvoiceData {
  invoiceData: Omit<Invoice, 'id' | 'createdAt'>;
  items: InvoiceItem[];
  customer?: Customer;
  cashAmount: number;
  cardAmount: number;
}

export async function sendInvoice({ invoiceData, items, customer, cashAmount, cardAmount }: SendInvoiceData) {
    if (!isConfigured) {
        return { success: false, error: 'Firebase is not configured.' };
    }
    if (!customer) {
      return { success: false, error: 'Customer is required.' };
    }

    // Money handed back as change was never kept, so it is not recorded as paid
    const cents = (n: number) => Math.round(n * 100) / 100;
    const change = Math.max(0, cents(cashAmount + cardAmount - invoiceData.total));
    const cashKept = cents(Math.max(0, cashAmount - change));
    const cardKept = cents(cardAmount - Math.max(0, change - cashAmount));
    const totalPaid = cents(cashKept + cardKept);

    try {
        // Numbered now, not when the page was opened, so two open sale pages can't share a number
        const invoiceNumber = await getLatestInvoiceNumber();
        const batch = writeBatch(db);
        const dataDocRef = doc(db, DATA_PATH);

        const amountDue = cents(invoiceData.total - totalPaid);
        let status: Invoice['status'] = 'Draft';
        if (totalPaid <= 0 && invoiceData.total > 0) status = 'Unpaid';
        else if (amountDue > 0) status = 'Partial';
        else status = 'Paid';

        const finalInvoiceData: any = {
            ...invoiceData,
            invoiceNumber,
            status,
            amountPaid: totalPaid,
            paymentIds: [],
        };

        const invoiceRef = await _createInvoiceWithItems(batch, { invoiceData: finalInvoiceData, items, customer });

        if (totalPaid > 0) {
            const paymentId = await _createPaymentWithinTransaction(
              batch, 
              customer.id, 
              totalPaid, 
              { cashAmount: cashKept, cardAmount: cardKept, checkAmount: 0 },
              [invoiceRef.id]
            );
            // Update the invoice with the actual payment ID
            batch.update(invoiceRef, { paymentIds: [paymentId] });
        }
        
        if (customer.id !== WALK_IN_CUSTOMER_ID && amountDue > 0) {
            const customerRef = doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${customer.id}`);
            batch.update(customerRef, { debt: increment(amountDue) });
        }
        
        await batch.commit();

        revalidatePath('/dashboard/invoices');
        revalidatePath('/dashboard/inventory');
        revalidatePath('/dashboard/inventory/history');
        revalidatePath(`/dashboard/customers/${customer.id}`);
        revalidatePath('/dashboard/customers');
        revalidatePath('/dashboard/finance');

        return { success: true, invoiceId: invoiceRef.id, invoiceNumber };

    } catch (error) {
        console.error('Error sending invoice and updating inventory:', error);
        if (error instanceof Error) {
            return { success: false, error: `Failed to send invoice: ${error.message}` };
        }
        return { success: false, error: 'An unknown error occurred while sending the invoice.' };
    }
}

interface UpdateInvoicePayload {
  originalInvoice: InvoiceDetail;
  updatedInvoice: Omit<Invoice, 'id' | 'createdAt' | 'status'>;
  updatedItems: InvoiceItem[];
}

export async function updateInvoice({ originalInvoice, updatedInvoice, updatedItems }: UpdateInvoicePayload): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const invoiceRef = doc(dataDocRef, `${INVOICES_COLLECTION}/${originalInvoice.id}`);
    
    // Server-side validation: Fetch the latest invoice state
    const currentInvoiceSnap = await getDoc(invoiceRef);
    if (!currentInvoiceSnap.exists()) {
        return { success: false, error: 'Invoice not found.' };
    }
    const currentInvoice = currentInvoiceSnap.data() as Invoice;

    if (currentInvoice.status !== 'Unpaid') {
      return { success: false, error: `Cannot edit an invoice with status "${currentInvoice.status}".` };
    }

    const problem = serializedItemsError(updatedItems);
    if (problem) {
      return { success: false, error: problem };
    }

    const batch = writeBatch(db);

    // --- 1. Detect Changes and Create History Entry ---
    const changes: EditHistoryEntry['changes'] = {};

    // Compare simple fields
    if (originalInvoice.customer.id !== updatedInvoice.customerId) {
      changes.customer = { from: originalInvoice.customer.name, to: updatedInvoice.customerName };
    }
    if (originalInvoice.dueDate !== updatedInvoice.dueDate) {
      changes.dueDate = { from: originalInvoice.dueDate, to: updatedInvoice.dueDate };
    }
    if (originalInvoice.summary !== updatedInvoice.summary) {
      changes.summary = { from: originalInvoice.summary || 'N/A', to: updatedInvoice.summary || 'N/A' };
    }
    if (originalInvoice.total !== updatedInvoice.total) {
      changes.totalAmount = { from: originalInvoice.total.toFixed(2), to: updatedInvoice.total.toFixed(2) };
    }
    
    // Compare items
    const originalItemsMap = new Map(originalInvoice.items.map(item => [stockIdOf(item), item]));
    const updatedItemsMap = new Map(updatedItems.map(item => [stockIdOf(item), item]));

    // Check for removed and modified items
    for (const [id, originalItem] of originalItemsMap.entries()) {
      const updatedItem = updatedItemsMap.get(id);
      if (!updatedItem) {
        changes[`removedItem_${id.slice(0,5)}`] = { from: originalItem.productName, to: 'Removed' };
      } else {
        if (originalItem.quantity !== updatedItem.quantity) {
          changes[`itemQty_${id.slice(0,5)}`] = { from: `${originalItem.productName} (Qty: ${originalItem.quantity})`, to: `Qty: ${updatedItem.quantity}` };
        }
        if (originalItem.unitPrice !== updatedItem.unitPrice) {
          changes[`itemPrice_${id.slice(0,5)}`] = { from: `${originalItem.productName} (Price: ${originalItem.unitPrice.toFixed(2)})`, to: `Price: ${updatedItem.unitPrice.toFixed(2)}` };
        }
      }
    }

    // Check for added items
    for (const [id, updatedItem] of updatedItemsMap.entries()) {
      if (!originalItemsMap.has(id)) {
        changes[`addedItem_${id.slice(0,5)}`] = { from: 'Not present', to: updatedItem.productName };
      }
    }

    if (Object.keys(changes).length > 0) {
      const historyRef = doc(collection(invoiceRef, 'edit_history'));
      const historyEntry: Omit<EditHistoryEntry, 'id'> = {
        timestamp: serverTimestamp(),
        user: 'admin_user', // Hardcoded for now
        changes: changes,
      };
      batch.set(historyRef, historyEntry);
    }
    
    // --- 2. Update Invoice Document ---
    batch.update(invoiceRef, updatedInvoice as any);

    // --- 3. Update/Re-create Items Subcollection ---
    const oldItemsSnapshot = await getDocs(collection(invoiceRef, 'invoice_items'));
    oldItemsSnapshot.docs.forEach(doc => batch.delete(doc.ref));

    for (const [position, item] of updatedItems.entries()) {
      const newItemRef = doc(collection(invoiceRef, 'invoice_items'));
      batch.set(newItemRef, { ...item, position });
    }
    
    // --- 4. Keep phone stock in step with the invoice ---
    // Compare with the saved items, not the ones the page was opened with
    const savedPhoneIds = new Set(
      oldItemsSnapshot.docs
        .map(d => ({ id: d.id, ...d.data() } as InvoiceItem))
        .filter(isSerializedItem)
        .map(stockIdOf)
    );
    const updatedPhones = updatedItems.filter(isSerializedItem);
    const updatedPhoneIds = new Set(updatedPhones.map(stockIdOf));

    // Phones added while editing are sold now
    const addedPhones = updatedPhones.filter(item => !savedPhoneIds.has(stockIdOf(item)));
    if (addedPhones.length > 0) {
      const [{ products, warrantyMonths }, customerSnap] = await Promise.all([
        readPhonesForSale(addedPhones),
        getDoc(doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${updatedInvoice.customerId}`)),
      ]);
      for (const item of addedPhones) {
        const product = products.get(stockIdOf(item))!;
        writePhoneSale(batch, {
          product,
          amount: item.total,
          months: product.catalogId ? warrantyMonths.get(product.catalogId) || 0 : 0,
          customer: { id: updatedInvoice.customerId, phone: customerSnap.data()?.phone || '' },
          customerName: updatedInvoice.customerName || customerSnap.data()?.name || '',
          invoiceId: originalInvoice.id,
          invoiceNumber: updatedInvoice.invoiceNumber,
          issueDate: updatedInvoice.issueDate,
        });
      }
    }

    // Phones taken off the invoice go back in stock. Only when this invoice is the one that
    // sold them: a phone since sold on another invoice must stay sold.
    if ([...savedPhoneIds].some(id => !updatedPhoneIds.has(id))) {
      const [historySnap, warrantiesSnap] = await Promise.all([
        getDocs(query(collection(dataDocRef, INVENTORY_HISTORY_COLLECTION), where('invoiceId', '==', originalInvoice.id))),
        getDocs(query(collection(dataDocRef, WARRANTIES_COLLECTION), where('invoiceId', '==', originalInvoice.id))),
      ]);
      const isRemoved = (id: string) => savedPhoneIds.has(id) && !updatedPhoneIds.has(id);
      for (const record of historySnap.docs) {
        const { id, status } = record.data() as ProductHistory;
        if (status !== 'Sold' || !isRemoved(id)) continue;
        batch.update(doc(dataDocRef, `${INVENTORY_COLLECTION}/${id}`), { status: 'Available', updatedAt: serverTimestamp() });
        batch.update(record.ref, { status: 'Voided' });
      }
      warrantiesSnap.docs
        .filter(w => isRemoved(w.data().inventoryId) && w.data().status !== 'void')
        .forEach(w => batch.update(w.ref, { status: 'void', voidReason: 'Removed from invoice' }));
    }

    // --- 5. Keep the stored debt in step, moving it when the invoice changes customer ---
    const previousCustomerId = currentInvoice.customerId;
    const adjustDebt = (customerId: string, amount: number) => {
      if (amount === 0 || customerId === WALK_IN_CUSTOMER_ID) return;
      batch.update(doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${customerId}`), { debt: increment(amount) });
    };
    if (previousCustomerId === updatedInvoice.customerId) {
      adjustDebt(previousCustomerId, updatedInvoice.total - currentInvoice.total);
    } else {
      adjustDebt(previousCustomerId, -currentInvoice.total);
      adjustDebt(updatedInvoice.customerId, updatedInvoice.total);
    }

    await batch.commit();

    revalidatePath(`/dashboard/invoices`);
    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/inventory/history');
    revalidatePath(`/dashboard/invoices/${originalInvoice.id}/edit`);
    revalidatePath(`/dashboard/invoices/${originalInvoice.id}`);
    revalidatePath(`/dashboard/invoices/${originalInvoice.id}/history`);
    revalidatePath(`/dashboard/customers`);
    revalidatePath(`/dashboard/customers/${originalInvoice.customer.id}`);
    revalidatePath(`/dashboard/customers/${updatedInvoice.customerId}`);


    return { success: true };
  } catch (error) {
    console.error('Error updating invoice:', error);
    if (error instanceof Error) {
      return { success: false, error: `Failed to update invoice: ${error.message}` };
    }
    return { success: false, error: 'An unknown error occurred while updating the invoice.' };
  }
}


export async function archiveInvoice(invoice: InvoiceDetail): Promise<{ success: boolean, error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const originalInvoiceRef = doc(dataDocRef, `${INVOICES_COLLECTION}/${invoice.id}`);

    // Server-side validation
    const currentInvoiceSnap = await getDoc(originalInvoiceRef);
    if (!currentInvoiceSnap.exists()) {
        return { success: false, error: 'Invoice not found.' };
    }
    const currentInvoice = currentInvoiceSnap.data() as Invoice;

    if (currentInvoice.status !== 'Unpaid') {
      return { success: false, error: `Cannot void an invoice with status "${currentInvoice.status}".` };
    }

    const batch = writeBatch(db);
    
    batch.update(originalInvoiceRef, { status: 'Voided' });

    // Since we now only allow voiding 'Unpaid' invoices, the debt reversal logic simplifies.
    // We just reverse the full total of the invoice.
    if (invoice.customer.id !== WALK_IN_CUSTOMER_ID) {
        const customerRef = doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${invoice.customer.id}`);
        batch.update(customerRef, { debt: increment(-invoice.total) });
    }
    
    const inventoryHistoryRef = collection(dataDocRef, INVENTORY_HISTORY_COLLECTION);
    const q = query(inventoryHistoryRef, where('invoiceId', '==', invoice.id));
    const historyItemsSnap = await getDocs(q);

    for (const docSnap of historyItemsSnap.docs) {
      const historyItem = docSnap.data() as ProductHistory;
      
      // A phone already taken off this invoice may have been sold again since; leave it alone
      if (historyItem.status !== 'Sold') continue;

      // Since we now keep items in inventory, just update their status back to Available
      if (historyItem.id) {
        const inventoryRef = doc(dataDocRef, `${INVENTORY_COLLECTION}/${historyItem.id}`);
        batch.update(inventoryRef, { 
          status: 'Available',
          updatedAt: serverTimestamp()
        }); 
      }
      
      // Mark history entry as voided
      batch.update(docSnap.ref, { status: 'Voided' });
    }

    // Void the warranty tickets of this sale
    const warrantiesSnap = await getDocs(query(collection(dataDocRef, WARRANTIES_COLLECTION), where('invoiceId', '==', invoice.id)));
    warrantiesSnap.docs.forEach(w => batch.update(w.ref, { status: 'void', voidReason: 'Sale voided' }));

    await batch.commit();

    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/inventory/history');
    revalidatePath(`/dashboard/customers/${invoice.customer.id}`);
    revalidatePath('/dashboard/customers');


    return { success: true };
  } catch (error) {
    console.error('Error archiving invoice:', error);
    if (error instanceof Error) {
      return { success: false, error: `Failed to archive invoice: ${error.message}` };
    }
    return { success: false, error: 'An unknown error occurred while archiving the invoice.' };
  }
}

    
