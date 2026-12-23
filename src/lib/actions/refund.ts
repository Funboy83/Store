

'use server';

import { revalidatePath } from 'next/cache';
import { db, isConfigured } from '@/lib/firebase';
import { collection, doc, runTransaction, serverTimestamp, getDoc, increment, query, where, getDocs } from 'firebase/firestore';
import type { Invoice, InvoiceDetail, InvoiceItem, Customer, CreditNote, Product } from '@/lib/types';
import { _createInvoiceWithItems, getLatestInvoiceNumber } from './invoice';
import { imeiFromInvoiceItem } from '../imei';
import { addMonths, todayIso } from '../warranty-utils';
import { serializedItemsError } from '../sale-lines';
import { _createPaymentWithinTransaction } from './payment';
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
}

export async function processRefundExchange(payload: ProcessRefundExchangePayload): Promise<{ success: boolean; error?: string }> {
    if (!isConfigured) {
        return { success: false, error: 'Firebase is not configured.' };
    }

    const { originalInvoice, returnedItems, exchangeItems, customer, paymentMade, refundMethod } = payload;

    const problem = serializedItemsError(exchangeItems);
    if (problem) {
        return { success: false, error: problem };
    }
    
    const totalCredit = returnedItems.reduce((acc, item) => acc + item.total, 0);
    const exchangeTotal = exchangeItems.reduce((acc, item) => acc + item.total, 0);
    const finalBalance = exchangeTotal - totalCredit;
    const totalNewPayment = paymentMade.cash + paymentMade.card;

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
            const remainingCreditAfterExchange = totalCredit - creditToApply;
            
            const creditNoteData: Omit<CreditNote, 'id'> = {
                creditNoteNumber: String(creditNoteNumber),
                originalInvoiceId: originalInvoice.id,
                customerId: customer.id,
                issueDate: new Date().toISOString().split('T')[0],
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
                        date: new Date().toISOString().split('T')[0],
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
                const finalAmountPaidOnNewInvoice = creditToApply + totalNewPayment;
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
                    issueDate: new Date().toISOString().split('T')[0],
                    dueDate: new Date().toISOString().split('T')[0],
                    status: newInvoiceStatus,
                    amountPaid: finalAmountPaidOnNewInvoice,
                    paymentIds: [],
                    relatedCreditNoteId: creditNoteRef.id,
                    createdAt: serverTimestamp()
                };

                transaction.set(newInvoiceRef, newInvoiceData);
                
                // Create invoice items
                for (const item of exchangeItems) {
                    const itemRef = doc(collection(newInvoiceRef, 'items'));
                    const product = item.isCustom ? undefined : exchangeProducts.find(p => p.id === (item.inventoryId || item.id));
                    transaction.set(itemRef, {
                        ...item,
                        ...(product ? { inventoryId: product.id, imei: product.imei } : {}),
                        invoiceId: newInvoiceRef.id,
                        createdAt: serverTimestamp()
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
                        const start = todayIso();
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
                
                transaction.update(creditNoteRef, { newExchangeInvoiceId: newInvoiceRef.id, status: 'fully_used' });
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
            }            // === 5. Update Customer Debt (Only for Store Credit) ===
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
