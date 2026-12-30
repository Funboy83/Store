import { doc, updateDoc } from 'firebase/firestore';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Invoice, InvoiceItem, Product } from '@/lib/types';
import { catalogDisplayName, MAX_PHONES_PER_RECEIPT } from '@/lib/catalog-utils';
import { isValidImeiOrSerial, normalizeImei } from '@/lib/imei';
import { invoiceItemFromProduct, MAX_PHONES_PER_INVOICE } from '@/lib/sale-lines';
import { todayIso } from '@/lib/warranty-utils';
import { addCatalogProduct } from '@/lib/actions/catalog';
import { quickAddCustomer } from '@/lib/actions/customers';
import { archiveInvoice, sendInvoice } from '@/lib/actions/invoice';
import { applyPayment } from '@/lib/actions/payment';
import { createPhoneReceipt } from '@/lib/actions/phone-receipts';
import { createSupplier } from '@/lib/actions/suppliers';
import {
  ApiError, WALK_IN_CUSTOMER_ID, dataDoc, money, readCatalog, readCustomers, readInvoices,
  readPhonesByImei, readSuppliers, search, toCents,
} from './data';
import { findInvoice, invoiceDue, readCustomerWithMoney, readInvoiceItems } from './lookups';

/**
 * A change that has been checked but not saved. `preview` is what the person is asked to approve,
 * and is also compared again at confirm time, so it must hold everything that matters.
 */
type Plan = { preview: Record<string, unknown>; save: () => Promise<Record<string, unknown>> };

const change = <S extends z.ZodTypeAny>(help: string, schema: S, plan: (input: z.output<S>) => Promise<Plan>) => ({ help, schema, plan });

const amount = z.number().finite().min(0).max(1_000_000).transform(money);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-MM-dd').refine(v => day(v) === v, 'Not a real date');
const text = z.string().trim();
const day = (v: string) => { const d = new Date(`${v}T00:00:00Z`); return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10); };

function must(result: { success: boolean; error?: string; imeiErrors?: string[] }) {
  if (!result.success) throw new ApiError([result.error || 'The change was not saved.', ...(result.imeiErrors || [])].join(' '));
}

/** Clean IMEIs, refusing bad ones and repeats. */
function cleanImeis(raw: string[]): string[] {
  const imeis = raw.map(normalizeImei);
  const bad = imeis.filter(i => !isValidImeiOrSerial(i));
  if (bad.length) throw new ApiError(`Not a valid IMEI/serial: ${bad.join(', ')}`);
  const repeated = imeis.filter((v, i) => imeis.indexOf(v) !== i);
  if (repeated.length) throw new ApiError(`Listed more than once: ${[...new Set(repeated)].join(', ')}`);
  return imeis;
}

async function nextInvoiceNumber(): Promise<string> {
  const numbers = (await readInvoices()).map(i => /^SALE-(\d+)/.exec(i.invoiceNumber || '')?.[1]).filter(Boolean).map(Number);
  return `SALE-${numbers.reduce((max, n) => Math.max(max, n), 999) + 1}`;
}

/** People already saved whose name or phone matches, so the same person is not added twice. */
function lookalikes(rows: { id: string; name: string; phone?: string }[], name: string, phone?: string) {
  const found = [...search(rows, name, r => ({ name: r.name })), ...(phone ? search(rows, phone, r => ({ name: '', phone: r.phone })) : [])];
  const unique = [...new Map(found.map(r => [r.id, r])).values()].slice(0, 5);
  return unique.length ? unique.map(r => ({ id: r.id, name: r.name, phone: r.phone || undefined })) : undefined;
}

export const changes = {
  sell: change(
    '{customerId | walkIn: name, phones?: [{imei, price?}], items?: [{name, qty, price}], cash?, card?, discount?, tax?, dueDate?, notes?} new sale; amounts in dollars, price defaults to the stock price, anything not paid becomes debt',
    z.object({
      customerId: z.string().min(1).optional(),
      walkIn: text.optional(),
      phones: z.array(z.object({ imei: z.string(), price: amount.optional() }).strict()).max(MAX_PHONES_PER_INVOICE).default([]),
      items: z.array(z.object({ name: text.min(1), qty: z.number().int().min(1).max(10_000), price: amount }).strict()).max(50).default([]),
      cash: amount.default(0), card: amount.default(0), discount: amount.default(0), tax: amount.default(0),
      dueDate: date.optional(), notes: text.default(''),
    }).strict(),
    async input => {
      if ((input.customerId === undefined) === (input.walkIn === undefined)) throw new ApiError('Give customerId or walkIn, not both.');
      if (!input.phones.length && !input.items.length) throw new ApiError('Add at least one phone or item.');
      const customerId = input.customerId ?? WALK_IN_CUSTOMER_ID;
      const { customer, debt } = await readCustomerWithMoney(customerId);
      const isWalkIn = customerId === WALK_IN_CUSTOMER_ID;
      const customerName = isWalkIn ? (input.walkIn ? `Walk-In - ${input.walkIn}` : customer.name) : customer.name;

      const imeis = cleanImeis(input.phones.map(p => p.imei));
      const records = await readPhonesByImei(imeis);
      const phones = imeis.map((imei, i) => {
        const units = records.filter(r => r.imei === imei);
        const available = units.filter(u => u.status === 'Available');
        if (available.length > 1) throw new ApiError(`${imei} is in stock twice. Fix that in the app first.`);
        if (!available.length) throw new ApiError(units.length ? `${imei} is already ${units[0].status.toLowerCase()}.` : `${imei} is not in stock.`);
        return { product: available[0] as Product, price: input.phones[i].price ?? money(available[0].price) };
      });

      const items: InvoiceItem[] = [
        ...phones.map(({ product, price }) => ({ ...invoiceItemFromProduct(product), unitPrice: price, total: price })),
        ...input.items.map((item, i) => ({
          id: `custom-${i + 1}`, productName: item.name, description: 'Custom item', quantity: item.qty,
          unitPrice: item.price, total: money(item.qty * item.price), isCustom: true,
        })),
      ];
      const subtotal = money(items.reduce((sum, i) => sum + i.total, 0));
      if (input.discount > subtotal) throw new ApiError('The discount is more than the sale.');
      const total = money(subtotal + input.tax - input.discount);
      const paid = money(input.cash + input.card);
      if (toCents(paid) > toCents(total)) throw new ApiError(`Paid ${paid} is more than the total ${total}.`);
      const due = money(total - paid);

      return {
        preview: {
          customer: customerName, phone: isWalkIn ? undefined : customer.phone || undefined,
          phones: phones.map(({ product, price }) => ({
            imei: product.imei, name: catalogDisplayName(product), price,
            stockPrice: price === money(product.price) ? undefined : money(product.price),
            belowCost: product.cost !== undefined && price < money(product.cost) ? money(product.cost) : undefined,
          })),
          items: input.items.length ? input.items : undefined,
          discount: input.discount || undefined, tax: input.tax || undefined, total,
          cash: input.cash || undefined, card: input.card || undefined, due,
          dueDate: input.dueDate, notes: input.notes || undefined,
          debtBefore: isWalkIn ? undefined : debt, debtAfter: isWalkIn ? undefined : money(debt + due),
          warning: isWalkIn && due > 0 ? 'Walk-in sale with money still owed: no customer record will carry this debt.' : undefined,
        },
        save: async () => {
          const invoiceNumber = await nextInvoiceNumber();
          const invoiceData: Omit<Invoice, 'id' | 'createdAt'> = {
            invoiceNumber, customerId, customerName, subtotal, tax: input.tax, discount: input.discount, total,
            issueDate: todayIso(), dueDate: input.dueDate || '', summary: input.notes, status: 'Draft', amountPaid: 0, paymentIds: [],
          };
          const result = await sendInvoice({ invoiceData, items, customer, cashAmount: input.cash, cardAmount: input.card });
          must(result);
          return { invoice: 'invoiceNumber' in result ? result.invoiceNumber : invoiceNumber, id: 'invoiceId' in result ? result.invoiceId : undefined, total, due };
        },
      };
    }),

  payment: change(
    '{customerId, cash?, check?, card?, notes?} money received from a customer, applied to their oldest unpaid invoices first (card also covers Zelle and wire)',
    z.object({ customerId: z.string().min(1), cash: amount.default(0), check: amount.default(0), card: amount.default(0), notes: text.optional() }).strict(),
    async input => {
      if (input.customerId === WALK_IN_CUSTOMER_ID) throw new ApiError('Walk-in sales share one record, so a payment could land on the wrong person. Use the app for this one.');
      const paid = money(input.cash + input.check + input.card);
      if (paid <= 0) throw new ApiError('The payment must be more than 0.');
      const { customer, invoices, debt } = await readCustomerWithMoney(input.customerId);
      // Same order as applyPayment
      const open = invoices.filter(i => ['Unpaid', 'Partial'].includes(i.status) && invoiceDue(i) > 0)
        .sort((a, b) => new Date(a.issueDate).getTime() - new Date(b.issueDate).getTime());
      let left = paid;
      const appliedTo = [];
      for (const invoice of open) {
        if (left <= 0) break;
        const use = Math.min(left, invoiceDue(invoice));
        appliedTo.push({ invoice: invoice.invoiceNumber, amount: money(use), stillDue: money(invoiceDue(invoice) - use) });
        left = money(left - use);
      }
      return {
        preview: {
          customer: customer.name, phone: customer.phone || undefined, amount: paid,
          cash: input.cash || undefined, check: input.check || undefined, card: input.card || undefined, notes: input.notes || undefined,
          appliedTo, debtBefore: debt, debtAfter: money(debt - paid),
          warning: left > 0 ? `${left} is more than the unpaid invoices and will be kept as credit.` : undefined,
        },
        save: async () => {
          must(await applyPayment({ customerId: input.customerId, cashAmount: input.cash, checkAmount: input.check, cardAmount: input.card, notes: input.notes }));
          return { customer: customer.name, paid, debt: (await readCustomerWithMoney(input.customerId)).debt };
        },
      };
    }),

  receive_stock: change(
    '{supplierId, lines: [{catalogId, imeis: [], unitCost, price?, grade?, condition?, battery?}], date?, reference?, notes?} add phones to stock; price defaults to the catalog price, condition to New, battery to 100',
    z.object({
      supplierId: z.string().min(1),
      lines: z.array(z.object({
        catalogId: z.string().min(1), imeis: z.array(z.string()).min(1), unitCost: amount, price: amount.optional(),
        grade: text.default(''), condition: text.default('New'), battery: z.number().int().min(0).max(100).default(100),
      }).strict()).min(1),
      date: date.optional(), reference: text.optional(), notes: text.optional(),
    }).strict(),
    async input => {
      const [suppliers, catalog] = await Promise.all([readSuppliers(), readCatalog()]);
      const supplier = suppliers.find(s => s.id === input.supplierId);
      if (!supplier) throw new ApiError(`No supplier with id ${input.supplierId}.`);
      const all = cleanImeis(input.lines.flatMap(l => l.imeis));
      if (all.length > MAX_PHONES_PER_RECEIPT) throw new ApiError(`A receipt can hold up to ${MAX_PHONES_PER_RECEIPT} phones.`);
      const inStock = (await readPhonesByImei(all)).filter(p => p.status === 'Available');
      if (inStock.length) throw new ApiError(`Already in stock: ${inStock.map(p => p.imei).join(', ')}`);
      const lines = input.lines.map(line => {
        const product = catalog.find(p => p.id === line.catalogId);
        if (!product || product.deleted) throw new ApiError(`No catalog model with id ${line.catalogId}.`);
        return { ...line, imeis: line.imeis.map(normalizeImei), price: line.price ?? money(product.price), name: catalogDisplayName(product) };
      });
      const receiptDate = input.date || todayIso();
      return {
        preview: {
          supplier: supplier.name, date: receiptDate, reference: input.reference, notes: input.notes,
          lines: lines.map(l => ({ name: l.name, qty: l.imeis.length, imeis: l.imeis, unitCost: l.unitCost, price: l.price, condition: l.condition, grade: l.grade || undefined, battery: l.battery })),
          phones: all.length, totalCost: money(lines.reduce((sum, l) => sum + l.unitCost * l.imeis.length, 0)),
        },
        save: async () => {
          const result = await createPhoneReceipt({
            supplierId: supplier.id, date: receiptDate, reference: input.reference, notes: input.notes,
            lines: lines.map(({ name: _name, ...line }) => line),
          });
          must(result);
          return { receipt: result.receiptNumber, phones: all.length };
        },
      };
    }),

  void_invoice: change(
    '{invoice: number or id} cancel an unpaid sale and put its phones back in stock',
    z.object({ invoice: text.min(1) }).strict(),
    async input => {
      const invoice = await findInvoice(input.invoice);
      if (invoice.status !== 'Unpaid') throw new ApiError(`${invoice.invoiceNumber} is ${invoice.status}; only Unpaid invoices can be voided.`);
      const [{ customer, debt }, items] = await Promise.all([readCustomerWithMoney(invoice.customerId), readInvoiceItems(invoice.id)]);
      return {
        preview: {
          invoice: invoice.invoiceNumber, id: invoice.id, date: invoice.issueDate, customer: invoice.customerName || customer.name, total: money(invoice.total),
          items: items.map(i => [i.productName, i.imei].filter(Boolean).join(' ')),
          debtAfter: customer.id === WALK_IN_CUSTOMER_ID ? undefined : money(debt - invoiceDue(invoice)),
        },
        save: async () => {
          must(await archiveInvoice({ ...invoice, customer, items }));
          return { voided: invoice.invoiceNumber };
        },
      };
    }),

  add_customer: change('{name, phone?, email?}', z.object({ name: text.min(2), phone: text.optional(), email: text.email().optional() }).strict(), async input => ({
    preview: { ...input, alreadySaved: lookalikes(await readCustomers(), input.name, input.phone) },
    save: async () => {
      const result = await quickAddCustomer(input);
      if (!result.success) throw new ApiError(result.error);
      return { id: result.customer.id, name: result.customer.name };
    },
  })),

  update_customer: change('{id, name?, phone?, email?, notes?} only the fields given change',
    z.object({ id: z.string().min(1), name: text.min(2).optional(), phone: text.optional(), email: text.email().or(z.literal('')).optional(), notes: text.optional() }).strict(),
    async ({ id, ...input }) => {
      if (id === WALK_IN_CUSTOMER_ID) throw new ApiError('The walk-in record is shared and can\'t be changed.');
      const customer = (await readCustomers()).find(c => c.id === id);
      if (!customer) throw new ApiError(`No customer with id ${id}.`);
      const fields = Object.fromEntries(Object.entries(input).filter(([key, value]) => value !== undefined && value !== ((customer as any)[key] ?? '')));
      if (!Object.keys(fields).length) throw new ApiError('Nothing would change.');
      return {
        preview: { customer: customer.name, changes: Object.fromEntries(Object.entries(fields).map(([k, to]) => [k, { from: (customer as any)[k] ?? '', to }])) },
        save: async () => {
          await updateDoc(doc(dataDoc(), `customers/${id}`), fields);
          revalidatePath('/dashboard/customers');
          revalidatePath(`/dashboard/customers/${id}`);
          return { id, updated: Object.keys(fields) };
        },
      };
    }),

  add_supplier: change('{name, phone?, email?}', z.object({ name: text.min(2), phone: text.optional(), email: text.email().optional() }).strict(), async input => ({
    preview: { ...input, alreadySaved: lookalikes(await readSuppliers(), input.name, input.phone) },
    save: async () => {
      const result = await createSupplier({ name: input.name, phone: input.phone || '', email: input.email || '' });
      must(result);
      return { id: result.supplierId, name: input.name };
    },
  })),

  add_model: change('{brand, model, storage, color, carrier?, price, cost?, warrantyMonths?, upc?, partNumber?} new phone model in the catalog',
    z.object({
      brand: text.min(1), model: text.min(1), storage: text.min(1), color: text.min(1), carrier: text.optional(), price: amount,
      cost: amount.optional(), warrantyMonths: z.number().int().min(0).max(120).optional(), upc: text.optional(), partNumber: text.optional(),
    }).strict(),
    async input => ({
      preview: { ...input },
      save: async () => {
        const form = new FormData();
        Object.entries(input).forEach(([key, value]) => { if (value !== undefined) form.set(key, String(value)); });
        const result = await addCatalogProduct({}, form);
        if (!result.success) throw new ApiError(Object.values(result.errors || {}).flat().join(' ') || 'The model was not saved.');
        return { id: result.id };
      },
    })),
};
