import type { InvoicePrintData, RepairSlipData } from './print-templates';
import type { InvoiceDetail } from './types';

// Made-up sale and repair shown while editing the print templates.

const phone = (id: string, imei: string) => ({
  id, inventoryId: id, imei, productName: 'Apple iPhone 15', description: `${imei} - 128GB - Black`, quantity: 1, unitPrice: 520, total: 520, isCustom: false,
});

export function sampleInvoice(): InvoiceDetail {
  const today = new Date().toISOString();
  return {
    id: 'sample',
    invoiceNumber: 'INV-1024',
    issueDate: today.slice(0, 10),
    customer: { name: 'Sample Customer', phone: '555-0100', email: 'customer@example.com' },
    items: [phone('a', '350000000000011'), phone('b', '350000000000029'), { id: 'c', productName: 'Screen protector', description: '', quantity: 2, unitPrice: 10, total: 20, isCustom: true }],
    subtotal: 1060,
    tax: 0,
    discount: 10,
    total: 1050,
    amountPaid: 800,
    status: 'Partial',
    payments: [{ id: 'p', paymentDate: today, amountPaid: 800, tenderDetails: [] }],
  } as unknown as InvoiceDetail;
}

export function sampleSlip(): RepairSlipData {
  return {
    jobId: '1042', customerName: 'Sample Customer', customerPhone: '555-0100', device: 'Apple iPhone 14 Pro', imei: '350000000000037',
    problem: 'Cracked screen, touch not working', conditions: ['Scratched back'], price: 180, deposit: 50, createdAt: new Date().toISOString(),
  };
}

export function sampleReceipt(): InvoicePrintData {
  return {
    jobId: '1042', invoiceNumber: '1042', customerName: 'Sample Customer', customerPhone: '555-0100', deviceInfo: 'Apple iPhone 14 Pro',
    problemDescription: 'Cracked screen, touch not working', laborCost: 80, partsCost: 100, totalAmount: 180, paymentMethod: 'Cash', paidAmount: 180, profit: 0,
    createdAt: new Date().toISOString(),
    usedServices: [{ serviceName: 'Screen repair', quantity: 1, price: 80, total: 80 }],
    usedParts: [{ partName: 'iPhone 14 Pro screen', quantity: 1, cost: 100, total: 100 }],
  };
}
