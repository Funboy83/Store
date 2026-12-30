import { collection, doc, getDocs, where } from 'firebase/firestore';
import { z } from 'zod';
import type { Customer, GeneralItem, Invoice, InvoiceItem, Part, Payment } from '@/lib/types';
import { customerBalances, openCents } from '@/lib/customer-balance';
import { catalogDisplayName, findCatalogByCode } from '@/lib/catalog-utils';
import { imeiFromInvoiceItem } from '@/lib/imei';
import { lookupImei } from '@/lib/actions/imei-lookup';
import { todayIso, warrantyState } from '@/lib/warranty-utils';
import {
  ApiError, WALK_IN_CUSTOMER_ID, dataDoc, day, money, readAll, readAvailablePhones, readCatalog,
  readCustomers, readInvoices, readPayments, readSuppliers, search,
} from './data';

// Results are kept short on purpose: they are read by Claude, and every field costs tokens.

const limit = z.number().int().min(1).max(200).default(20);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-MM-dd');
const q = z.string().trim().min(1).optional();

/** The first rows, saying how many there are when some are left out. */
function page<T, R>(rows: T[], max: number, shape: (row: T) => R) {
  return { total: rows.length, rows: rows.slice(0, max).map(shape) };
}

export const invoiceDue = (invoice: Invoice) => openCents(invoice) / 100;

function invoiceRow(invoice: Invoice, customers?: Map<string, Customer>) {
  const due = invoiceDue(invoice);
  return {
    id: invoice.id,
    number: invoice.invoiceNumber,
    date: invoice.issueDate,
    customer: customers ? invoice.customerName || customers.get(invoice.customerId)?.name : undefined,
    total: money(invoice.total),
    due: due || undefined,
    status: invoice.status,
  };
}

function paymentRow(payment: Payment) {
  return {
    date: day(payment.paymentDate),
    amount: money(payment.amountPaid),
    how: (payment.tenderDetails || []).map(t => t.method).join('+') || undefined,
    type: payment.type === 'refund' ? 'refund' : undefined,
    notes: payment.notes || undefined,
  };
}

const byNewest = (a: Invoice, b: Invoice) =>
  (b.issueDate || '').localeCompare(a.issueDate || '') ||
  String(b.invoiceNumber || '').localeCompare(String(a.invoiceNumber || ''), undefined, { numeric: true });

const paymentTime = (p: Payment) => p.paymentDate?.toMillis?.() ?? (Date.parse(p.paymentDate) || 0);

export async function readCustomerWithMoney(id: string) {
  const [customers, invoices, payments] = await Promise.all([
    readCustomers(),
    readInvoices(where('customerId', '==', id)),
    readPayments(where('customerId', '==', id)),
  ]);
  const customer = customers.find(c => c.id === id);
  if (!customer) throw new ApiError(`No customer with id ${id}.`);
  return { customer, invoices, payments, debt: customerBalances(invoices, payments).get(id) || 0 };
}

export async function findInvoice(idOrNumber: string): Promise<Invoice> {
  const invoices = await readInvoices();
  const wanted = idOrNumber.trim().toUpperCase();
  const matches = invoices.filter(i => i.id === idOrNumber.trim() || String(i.invoiceNumber || '').toUpperCase() === wanted);
  if (matches.length === 0) throw new ApiError(`No invoice ${idOrNumber}.`);
  if (matches.length > 1) {
    throw new ApiError(`More than one invoice is numbered ${idOrNumber}. Use its id: ${matches.map(m => `${m.id} (${m.issueDate}, ${money(m.total)})`).join(', ')}`);
  }
  return matches[0];
}

export async function readInvoiceItems(invoiceId: string): Promise<InvoiceItem[]> {
  const snap = await getDocs(collection(doc(dataDoc(), `invoices/${invoiceId}`), 'invoice_items'));
  return snap.docs
    .map(d => ({ ...d.data(), id: d.id }) as InvoiceItem)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

const lookup = <S extends z.ZodTypeAny>(help: string, schema: S, run: (input: z.output<S>) => Promise<unknown>) => ({ help, schema, run });

export const lookups = {
  summary: lookup('store totals: sales today and this month, money owed, stock', z.object({}).strict(), async () => {
    const [invoices, payments, phones] = await Promise.all([readInvoices(), readPayments(), readAvailablePhones()]);
    const today = todayIso();
    const sales = (from: string) => {
      const rows = invoices.filter(i => i.status !== 'Voided' && (i.issueDate || '') >= from && (i.issueDate || '') <= today);
      return { invoices: rows.length, total: money(rows.reduce((sum, i) => sum + (Number(i.total) || 0), 0)) };
    };
    const owing = [...customerBalances(invoices, payments)].filter(([, debt]) => debt > 0);
    return {
      today,
      salesToday: sales(today),
      salesThisMonth: sales(`${today.slice(0, 7)}-01`),
      owed: { customers: owing.length, total: money(owing.reduce((sum, [, debt]) => sum + debt, 0)) },
      phonesInStock: { count: phones.length, askingTotal: money(phones.reduce((sum, p) => sum + (Number(p.price) || 0), 0)) },
    };
  }),

  customers: lookup('{q?: name or phone, owing?: true, limit?} find customers and what they owe',
    z.object({ q, owing: z.boolean().optional(), limit }).strict(), async input => {
      const [customers, invoices, payments] = await Promise.all([readCustomers(), readInvoices(), readPayments()]);
      const balances = customerBalances(invoices, payments);
      const debt = (c: Customer) => balances.get(c.id) || 0;
      let rows = search(customers, input.q, c => ({ name: c.name, phone: c.phone, extra: [c.email] }));
      if (input.owing) rows = rows.filter(c => debt(c) > 0).sort((a, b) => debt(b) - debt(a));
      return page(rows, input.limit, c => ({ id: c.id, name: c.name, phone: c.phone || undefined, debt: debt(c) }));
    }),

  customer: lookup('{id} contact details, debt, unpaid invoices, last 5 payments', z.object({ id: z.string().min(1) }).strict(), async ({ id }) => {
    const { customer, invoices, payments, debt } = await readCustomerWithMoney(id);
    return {
      id, name: customer.name, phone: customer.phone || undefined, email: customer.email || undefined, notes: customer.notes || undefined,
      debt,
      invoices: invoices.filter(i => i.status !== 'Voided').length,
      unpaid: invoices.filter(i => invoiceDue(i) > 0).sort(byNewest).map(i => invoiceRow(i)),
      payments: [...payments].sort((a, b) => paymentTime(b) - paymentTime(a)).slice(0, 5).map(paymentRow),
    };
  }),

  invoices: lookup('{customerId?, status?: Paid|Partial|Unpaid|Voided, from?, to?, limit?} newest first; voided ones only when asked',
    z.object({ customerId: z.string().optional(), status: z.enum(['Paid', 'Partial', 'Unpaid', 'Voided']).optional(), from: date.optional(), to: date.optional(), limit }).strict(),
    async input => {
      const [invoices, customers] = await Promise.all([
        input.customerId ? readInvoices(where('customerId', '==', input.customerId)) : readInvoices(),
        readCustomers(),
      ]);
      const names = new Map(customers.map(c => [c.id, c]));
      const rows = invoices.filter(i =>
        (input.status ? i.status === input.status : i.status !== 'Voided') &&
        (!input.from || (i.issueDate || '') >= input.from) &&
        (!input.to || (i.issueDate || '') <= input.to)
      ).sort(byNewest);
      return {
        sum: money(rows.reduce((sum, i) => sum + (Number(i.total) || 0), 0)),
        due: money(rows.reduce((sum, i) => sum + invoiceDue(i), 0)),
        ...page(rows, input.limit, i => invoiceRow(i, names)),
      };
    }),

  invoice: lookup('{invoice: number or id} one invoice with its items and IMEIs', z.object({ invoice: z.string().trim().min(1) }).strict(), async input => {
    const invoice = await findInvoice(input.invoice);
    const [items, customers] = await Promise.all([readInvoiceItems(invoice.id), readCustomers()]);
    return {
      ...invoiceRow(invoice, new Map(customers.map(c => [c.id, c]))),
      customerId: invoice.customerId,
      paid: money(invoice.amountPaid),
      tax: money(invoice.tax) || undefined,
      discount: money(invoice.discount) || undefined,
      notes: invoice.summary || undefined,
      items: items.map(i => ({ name: i.productName, imei: imeiFromInvoiceItem(i), detail: imeiFromInvoiceItem(i) ? undefined : i.description || undefined, qty: i.quantity, price: money(i.unitPrice) })),
    };
  }),

  payments: lookup('{customerId?, from?, to?, limit?} money received and refunded, newest first',
    z.object({ customerId: z.string().optional(), from: date.optional(), to: date.optional(), limit }).strict(), async input => {
      const [payments, customers] = await Promise.all([
        input.customerId ? readPayments(where('customerId', '==', input.customerId)) : readPayments(),
        readCustomers(),
      ]);
      const names = new Map(customers.map(c => [c.id, c.name]));
      const rows = payments
        .filter(p => (!input.from || day(p.paymentDate) >= input.from) && (!input.to || day(p.paymentDate) <= input.to))
        .sort((a, b) => paymentTime(b) - paymentTime(a));
      return {
        sum: money(rows.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0)),
        ...page(rows, input.limit, p => ({ customer: p.customerId === WALK_IN_CUSTOMER_ID ? 'Walk-in' : names.get(p.customerId), ...paymentRow(p) })),
      };
    }),

  stock: lookup('{q?: model, storage, color or IMEI, imeis?: true to list each IMEI, limit?} phones in stock, grouped by model',
    z.object({ q, imeis: z.boolean().optional(), limit }).strict(), async input => {
      const phones = search(await readAvailablePhones(), input.q, p => ({
        name: catalogDisplayName(p), extra: [p.imei, p.grade, p.condition, p.supplierName],
      }));
      const groups = new Map<string, { name: string; count: number; prices: number[]; imeis: string[] }>();
      for (const phone of phones) {
        const name = catalogDisplayName(phone);
        const group = groups.get(name) || { name, count: 0, prices: [], imeis: [] };
        group.count += 1;
        group.prices.push(money(phone.price));
        group.imeis.push(phone.imei);
        groups.set(name, group);
      }
      return {
        phones: phones.length,
        ...page([...groups.values()], input.limit, g => {
          const low = Math.min(...g.prices), high = Math.max(...g.prices);
          return { name: g.name, count: g.count, price: low === high ? low : `${low}-${high}`, imeis: input.imeis ? g.imeis : undefined };
        }),
      };
    }),

  imei: lookup('{imei} everything about one phone: status, price, cost, sale, warranty, repairs', z.object({ imei: z.string().trim().min(4) }).strict(), async input => {
    const found = await lookupImei(input.imei);
    if (!found || (!found.units.length && !found.events.length)) throw new ApiError(`Nothing found for ${input.imei}.`);
    return {
      imei: found.imei,
      units: found.units.map(u => ({
        name: catalogDisplayName(u), status: u.status, price: money(u.price), cost: u.cost === undefined ? undefined : money(u.cost),
        grade: u.grade || undefined, condition: u.condition || undefined, battery: u.battery,
        supplier: u.supplierName || undefined, receipt: u.receiptNumber || undefined,
      })),
      history: found.events.map(e => ({
        date: e.at.slice(0, 10), what: e.title, amount: e.amount,
        invoiceId: e.href?.startsWith('/dashboard/invoices/') ? e.href.split('/').pop() : undefined,
      })),
      warranty: found.warranties.map(w => ({ customer: w.customerName, until: w.endDate, state: warrantyState(w), invoice: w.invoiceNumber || undefined })),
    };
  }),

  catalog: lookup('{q?: model, UPC or part number, limit?} phone models that can be received into stock', z.object({ q, limit }).strict(), async input => {
    const catalog = (await readCatalog()).filter(p => p.active !== false && !p.deleted);
    const byCode = input.q ? findCatalogByCode(catalog, input.q) : undefined;
    const rows = byCode ? [byCode] : search(catalog, input.q, p => ({ name: catalogDisplayName(p), extra: [p.upc, p.partNumber] }));
    return page(rows, input.limit, p => ({ id: p.id, name: catalogDisplayName(p), price: money(p.price), cost: p.cost === undefined ? undefined : money(p.cost), warrantyMonths: p.warrantyMonths || undefined }));
  }),

  suppliers: lookup('{q?, limit?} find suppliers', z.object({ q, limit }).strict(), async input =>
    page(search(await readSuppliers(), input.q, s => ({ name: s.name, phone: s.phone, extra: [s.contactPerson] })), input.limit,
      s => ({ id: s.id, name: s.name, phone: s.phone || undefined }))),

  parts: lookup('{q?, limit?} repair parts and other items: quantity and price', z.object({ q, limit }).strict(), async input => {
    const [parts, items] = await Promise.all([readAll<Part>('parts'), readAll<GeneralItem>('general-inventory')]);
    const rows = [...parts.map(p => ({ ...p, kind: 'part' })), ...items.map(i => ({ ...i, kind: 'item' }))];
    return page(search(rows, input.q, r => ({ name: r.name, extra: [r.brand, r.model] })), input.limit,
      r => ({ kind: r.kind, name: r.name, qty: r.totalQuantityInStock || 0, price: money(r.price) }));
  }),
};
