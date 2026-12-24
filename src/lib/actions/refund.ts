

'use server';

import { revalidatePath } from 'next/cache';
import { db, isConfigured } from '@/lib/firebase';
import { collection, doc, runTransaction, serverTimestamp, getDoc, increment, query, where, getDocs } from 'firebase/firestore';
import type { Invoice, InvoiceDetail, InvoiceItem, Customer, CreditNote, Product } from '@/lib/types';
import { getLatestInvoiceNumber } from './invoice';
import { imeiFromInvoiceItem } from '../imei';
import { addMonths, dateOrToday } from '../warranty-utils';
import { WALK_IN_CUSTOMER_ID } from '../walk-in';
import { refundValue } from '../refund-value';
import { serializedItemsError } from '../sale-lines';
import { getLatestCreditNoteNumber } from './credit-note';

const DATA_PATH = 'app-data/cellsmart-data';
const INVOICES_COLLECTION = 'invoices';
const CUSTOMERS_COLLECTION = 'customers';
const CREDIT_NOTES_COLLECTION = 'credit_notes';
const PAYMENTS_COLLECTION = 'payments';
const INVENTORY_COLLECTION = 'inventory';
const INVENTORY_HISTORY_COLLECTION = 'inventory_history';
const CATALOG_COLLECTION = 'phone_catalog';
const WARRANTIES_COLLECTION = 'warranties';

interface ProcessRefundExchangePayload {
    originalInvoice: InvoiceDetail;
    returnedItems: InvoiceItem[];
    exchangeItems: InvoiceItem[];
    customer: Customer;
    paymentMade: {
        cash: number;
        card: number;
    };
    refundMethod?: 'Cash' | 'Card' | 'StoreCredit';
    /** Today in the store, from the browser */
    today?: string;
}

/** Ids of the lines of an invoice that were already given back on an earlier credit note. */
export async function getReturnedItemIds(invoiceId: string): Promise<string[]> {
    if (!isConfigured) return [];
    const notes = await getDocs(query(
        collection(doc(db, DATA_PATH), CREDIT_NOTES_COLLECTION),
        where('originalInvoiceId', '==', invoiceId)
    ));
    return notes.docs.flatMap(d => ((d.data() as CreditNote).items || []).map(item => item.id));
}

/** Refunds and exchanges of the last 30 days, for the numbers on the Refund & Exchange page. */
export async function getRefundStats(): Promise<{ refunds: number; exchanges: number; refundedValue: number }> {
    if (!isConfigured) return { refunds: 0, exchanges: 0, refundedValue: 0 };
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const snap = await getDocs(collection(doc(db, DATA_PATH), CREDIT_NOTES_COLLECTION));
    const recent = snap.docs.map(d => d.data() as CreditNote).filter(n => (n.issueDate || '') >= since);
    const exchanges = recent.filter(n => n.newExchangeInvoiceId).length;
    return {
        refunds: recent.length - exchanges,
        exchanges,
        refundedValue: recent.reduce((sum, n) => sum + (n.totalCredit || 0), 0),
    };
}

export async function processRefundExchange(payload: ProcessRefundExchangePayload): Promise<{ success: boolean; error?: string }> {
    if (!isConfigured) {
        return { success: false, error: 'Firebase is not configured.' };
    }

    const { originalInvoice, exchangeItems, customer, paymentMade, refundMethod } = payload;
    const today = dateOrToday(payload.today);

    const problem = serializedItemsError(exchangeItems);
    if (problem) {
        return { success: false, error: problem };
    }
    
    const cents = (n: number) => Math.round(n * 100) / 100;
    // Items come back at what was really paid for them, after the invoice's discount and tax
    const returnedItems = payload.returnedItems.map(item => ({ ...item, total: refundValue(originalInvoice, item) }));
    const totalCredit = cents(returnedItems.reduce((acc, item) => acc + item.total, 0));
    const exchangeTotal = cents(exchangeItems.reduce((acc, item) => acc + item.total, 0));
    // Anything handed over above what is owed is change, not a payment
    const newMoneyDue = Math.max(0, cents(exchangeTotal - totalCredit));
    const change = Math.max(0, cents(paymentMade.cash + paymentMade.card - newMoneyDue));
    const cashKept = cents(Math.max(0, paymentMade.cash - change));
    const cardKept = cents(paymentMade.card - Math.max(0, change - paymentMade.cash));
    const totalNewPayment = cents(cashKept + cardKept);
    const isWalkIn = customer.id === WALK_IN_CUSTOMER_ID;

    if (returnedItems.length === 0) {
        return { success: false, error: 'Select at least one item to return.' };
    }
    if (isWalkIn && refundMethod === 'StoreCredit') {
        return { success: false, error: 'A walk-in customer has no account for store credit. Refund cash or card instead.' };
    }

    try {
        // === SIMPLIFIED: Items now stay in inventory with 'Sold' status ===
        const dataDocRef = doc(db, DATA_PATH);
        let restoredCount = 0;
        
        // Warranty tickets of the original sale, so returned phones' warranties can be voided
        const originalWarranties = await getDocs(query(
            collection(dataDocRef, WARRANTIES_COLLECTION),
            where('invoiceId', '==', originalInvoice.id)
        ));

        await runTransaction(db, async (transaction) => {
            const originalInvoiceRef = doc(dataDocRef, `${INVOICES_COLLECTION}/${originalInvoice.id}`);
            const customerRef = doc(dataDocRef, `${CUSTOMERS_COLLECTION}/${customer.id}`);

            // === ALL READS MUST HAPPEN FIRST ===
            // Read customer document
            const customerDoc = await transaction.get(customerRef);

            // Reading the invoice here makes two refunds sent at the same time run one after the other
            const currentInvoice = await transaction.get(originalInvoiceRef);
            if (!currentInvoice.exists() || currentInvoice.data().status !== 'Paid') {
                throw new Error('Only a paid invoice can be refunded.');
            }
            const alreadyReturned = new Set(await getReturnedItemIds(originalInvoice.id));
            const twice = returnedItems.find(item => alreadyReturned.has(item.id));
            if (twice) {
                throw new Error(`${twice.productName} was already returned.`);
            }

            // Read the phones being returned and the phones given in exchange
            const returnedPhones = returnedItems.filter(item => !item.isCustom && item.inventoryId);
            const exchangePhones = exchangeItems.filter(item => !item.isCustom && (item.inventoryId || item.id));
            const returnedSnaps = await Promise.all(
                returnedPhones.map(item => transaction.get(doc(dataDocRef, `${INVENTORY_COLLECTION}/${item.inventoryId}`)))
            );
            const exchangeSnaps = await Promise.all(
                exchangePhones.map(item => transaction.get(doc(dataDocRef, `${INVENTORY_COLLECTION}/${item.inventoryId || item.id}`)))
            );
            const returnedProducts = new Map<string, Product>();
            returnedSnaps.forEach(snap => {
                if (snap.exists()) returnedProducts.set(snap.id, { id: snap.id, ...snap.data() } as Product);
            });
            const exchangeProducts: Product[] = exchangeSnaps.map((snap, i) => {
                const item = exchangePhones[i];
                if (!snap.exists()) {
                    throw new Error(`${item.productName} is not in inventory.`);
                }
                const product = { id: snap.id, ...snap.data() } as Product;
                if (product.status !== 'Available') {
                    throw new Error(`${item.productName} (${product.imei}) is already ${product.status.toLowerCase()} and can't be given in exchange.`);
                }
                return product;
            });
            const exchangeCatalogIds = [...new Set(exchangeProducts.map(p => p.catalogId).filter(Boolean) as string[])];
            const exchangeCatalogSnaps = await Promise.all(
                exchangeCatalogIds.map(id => transaction.get(doc(dataDocRef, `${CATALOG_COLLECTION}/${id}`)))
            );
            const warrantyMonths = new Map<string, number>();
            exchangeCatalogSnaps.forEach(snap => {
                if (snap.exists()) warrantyMonths.set(snap.id, Number(snap.data().warrantyMonths) || 0);
            });

            // === NOW ALL WRITES ===
            // 1. Create the Credit Note with custom number
            const creditNoteRef = doc(collection(dataDocRef, CREDIT_NOTES_COLLECTION));
            const creditNoteNumber = await getLatestCreditNoteNumber();
            const creditToApply = exchangeItems.length > 0 ? Math.min(totalCredit, exchangeTotal) : 0;
            const remainingCreditAfterExchange = cents(totalCredit - creditToApply);
            
            const creditNoteData: Omit<CreditNote, 'id'> = {
                creditNoteNumber: String(creditNoteNumber),
                originalInvoiceId: originalInvoice.id,
                customerId: customer.id,
                issueDate: today,
                items: returnedItems,
                totalCredit: totalCredit,
                remainingCredit: remainingCreditAfterExchange,
                status: remainingCreditAfterExchange > 0 ? 'available' : 'fully_used',
            };
            transaction.set(creditNoteRef, creditNoteData);

            transaction.update(originalInvoiceRef, { relatedCreditNoteId: creditNoteRef.id });

            // 2. Handle returned items: Update inventory status AND create audit history
            for (const item of returnedItems) {
                if (!item.isCustom && item.inventoryId) {
                    const inventoryRef = doc(dataDocRef, `${INVENTORY_COLLECTION}/${item.inventoryId}`);
                    
                    // Update inventory status back to Available
                    transaction.update(inventoryRef, {
                        status: 'Available',
                        updatedAt: serverTimestamp()
                    });
                    
                    // Create audit history record for the return, with the phone's real details
                    const product = returnedProducts.get(item.inventoryId);
                    const { createdAt: _c, updatedAt: _u, ...productDetails } = (product || {}) as any;
                    const returnHistoryRef = doc(collection(dataDocRef, INVENTORY_HISTORY_COLLECTION));
                    transaction.set(returnHistoryRef, {
                        brand: item.productName.split(' ')[0] || 'Unknown',
                        model: item.productName.split(' ').slice(1).join(' ') || 'Unknown',
                        price: item.unitPrice,
                        date: today,
                        ...productDetails,
                        id: item.inventoryId,
                        imei: product?.imei || imeiFromInvoiceItem(item) || 'N/A',
                        status: 'Returned' as const,
                        amount: -item.total, // Negative amount indicates return
                        movedAt: serverTimestamp(),
                        customerId: customer.id,
                        customerName: customer.name,
                        invoiceId: originalInvoice.id,
                        creditNoteId: creditNoteRef.id,
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp(),
                    });
                    
                    // Void this phone's warranty from the original sale
                    originalWarranties.docs
                        .filter(w => w.data().inventoryId === item.inventoryId && w.data().status !== 'void')
                        .forEach(w => transaction.update(w.ref, { status: 'void', voidReason: 'Returned' }));

                    restoredCount++;
                    console.log(`Restored inventory item ${item.inventoryId} (${item.productName}) back to Available status with audit trail`);
                }
            }
            
            // === 3. Create New Invoice for Exchange Items (Simplified) ===
            if (exchangeItems.length > 0) {
                const newInvoiceNumber = await getLatestInvoiceNumber();
                const newInvoiceRef = doc(collection(dataDocRef, INVOICES_COLLECTION));
                const finalAmountPaidOnNewInvoice = cents(creditToApply + totalNewPayment);
                const newPaymentRef = totalNewPayment > 0 ? doc(collection(dataDocRef, PAYMENTS_COLLECTION)) : null;
                const newInvoiceStatus: Invoice['status'] = finalAmountPaidOnNewInvoice >= exchangeTotal ? 'Paid' : (finalAmountPaidOnNewInvoice > 0 ? 'Partial' : 'Unpaid');

                // Create simplified invoice (without complex helper functions for now)
                const newInvoiceData = {
                    invoiceNumber: newInvoiceNumber,
                    customerId: customer.id,
                    customerName: originalInvoice.customer?.name || customer.name,
                    subtotal: exchangeTotal, 
                    tax: 0, 
                    discount: 0, 
                    total: exchangeTotal,
                    issueDate: today,
                    dueDate: today,
                    status: newInvoiceStatus,
                    amountPaid: finalAmountPaidOnNewInvoice,
                    paymentIds: newPaymentRef ? [newPaymentRef.id] : [],
                    relatedCreditNoteId: creditNoteRef.id,
                    createdAt: serverTimestamp()
                };

                transaction.set(newInvoiceRef, newInvoiceData);

                // The extra money taken, so it shows in Finance
                if (newPaymentRef) {
                    transaction.set(newPaymentRef, {
                        customerId: customer.id,
                        paymentDate: serverTimestamp(),
                        recordedBy: 'admin_user',
                        amountPaid: totalNewPayment,
                        type: 'payment',
                        appliedToInvoices: [newInvoiceRef.id],
                        tenderDetails: [
                            ...(cashKept > 0 ? [{ method: 'Cash', amount: cashKept }] : []),
                            ...(cardKept > 0 ? [{ method: 'Card/Zelle/Wire', amount: cardKept }] : []),
                        ],
                        notes: `Exchange for ${originalInvoice.invoiceNumber}`,
                    });
                }

                // Anything still unpaid is owed by the customer
                const stillOwed = cents(exchangeTotal - finalAmountPaidOnNewInvoice);
                if (stillOwed > 0 && !isWalkIn && customerDoc.exists()) {
                    transaction.update(customerRef, { debt: increment(stillOwed) });
                }
                
                // Create invoice items
                for (const [position, item] of exchangeItems.entries()) {
                    const itemRef = doc(collection(newInvoiceRef, 'invoice_items'));
                    const product = item.isCustom ? undefined : exchangeProducts.find(p => p.id === (item.inventoryId || item.id));
                    transaction.set(itemRef, {
                        ...item,
                        ...(product ? { inventoryId: product.id, imei: product.imei } : {}),
                        position,
                    });
                }

                // Mark the exchanged phones as sold, with a history record for each
                for (const product of exchangeProducts) {
                    const item = exchangePhones.find(i => (i.inventoryId || i.id) === product.id)!;
                    transaction.update(doc(dataDocRef, `${INVENTORY_COLLECTION}/${product.id}`), {
                        status: 'Sold',
                        updatedAt: serverTimestamp()
                    });
                    const { createdAt: _c, updatedAt: _u, ...productDetails } = product as any;
                    transaction.set(doc(collection(dataDocRef, INVENTORY_HISTORY_COLLECTION)), {
                        ...productDetails,
                        id: product.id,
                        imei: product.imei,
                        status: 'Sold' as const,
                        amount: item.total,
                        movedAt: serverTimestamp(),
                        customerId: customer.id,
                        customerName: originalInvoice.customer?.name || customer.name,
                        invoiceId: newInvoiceRef.id,
                    });

                    const months = product.catalogId ? warrantyMonths.get(product.catalogId) || 0 : 0;
                    if (months > 0) {
                        const start = today;
                        transaction.set(doc(collection(dataDocRef, WARRANTIES_COLLECTION)), {
                            imei: product.imei,
                            inventoryId: product.id,
                            catalogId: product.catalogId,
                            productName: [product.brand, product.model, product.storage, product.color].filter(Boolean).join(' '),
                            customerId: customer.id,
                            customerName: originalInvoice.customer?.name || customer.name,
                            customerPhone: customer.phone || '',
                            invoiceId: newInvoiceRef.id,
                            invoiceNumber: newInvoiceNumber,
                            months,
                            startDate: start,
                            endDate: addMonths(start, months),
                            status: 'active',
                            notes: 'Exchange',
                            createdAt: serverTimestamp(),
                        });
                    }
                }
                
                transaction.update(creditNoteRef, { newExchangeInvoiceId: newInvoiceRef.id });
            }
            
            // === 4. Simplified Refund Handling ===
            if (remainingCreditAfterExchange > 0 && refundMethod) {
                // Create simplified refund payment record
                const refundPaymentRef = doc(collection(dataDocRef, PAYMENTS_COLLECTION));
                const refundPaymentData = {
                    customerId: customer.id,
                    paymentDate: serverTimestamp(),
                    recordedBy: 'admin_user',
                    amountPaid: -remainingCreditAfterExchange, // Negative for refund
                    type: 'refund',
                    appliedToInvoices: [],
                    tenderDetails: [{
                        method: refundMethod,
                        amount: remainingCreditAfterExchange
                    }],
                    sourceCreditNoteId: creditNoteRef.id,
                    createdAt: serverTimestamp()
                };
                
                transaction.set(refundPaymentRef, refundPaymentData);
                transaction.update(creditNoteRef, { refundPaymentId: refundPaymentRef.id, status: 'refunded' });
            }
            // === 5. Update Customer Debt (Only for Store Credit) ===
            // Only add to debt if refund method is Store Credit
            // Cash/Card refunds are actual money transactions, not store credit
            if (remainingCreditAfterExchange > 0 && refundMethod === 'StoreCredit') {
                const debtChange = -remainingCreditAfterExchange; // Negative debt = store credit
                if (customerDoc.exists()) {
                    transaction.update(customerRef, { debt: increment(debtChange) });
                    console.log(`Added store credit of $${remainingCreditAfterExchange} to customer ${customer.name}`);
                } else {
                    console.warn(`Customer ${customer.id} not found in database path, skipping debt update`);
                }
            }
            // For Cash/Card refunds, no debt update needed - it's a real money transaction
        });

        // Revalidate paths after successful transaction
        revalidatePath('/dashboard/invoices');
        revalidatePath(`/dashboard/invoices/${originalInvoice.id}`);
        revalidatePath('/dashboard/inventory');
        revalidatePath('/dashboard/inventory/history');
        revalidatePath('/dashboard/customers');
        revalidatePath(`/dashboard/customers/${customer.id}`);
        revalidatePath('/dashboard/finance');

        console.log(`✓ Refund/exchange processed successfully. Restored ${restoredCount} items to inventory.`);
        return { success: true };
    } catch (error) {
        console.error('Error processing refund/exchange:', error);
        if (error instanceof Error) {
            return { success: false, error: `Transaction failed: ${error.message}` };
        }
        return { success: false, error: 'An unknown error occurred during the refund process.' };
    }
}
