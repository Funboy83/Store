import type { CatalogProduct, InvoiceItem, Product } from './types';
import { imeiFromInvoiceItem } from './imei';
import { catalogDisplayName } from './catalog-utils';
import { foldText } from './search-utils';

// Every phone is stored as its own invoice line (quantity 1) so returns,
// warranties and IMEI lookup can follow each unit. These helpers group those
// lines per phone model for people to read, where quantity = number of IMEIs.

// Each phone needs 4 writes (invoice line, stock, history, warranty); Firestore allows 500 per batch.
export const MAX_PHONES_PER_INVOICE = 100;

/** True when the line is one physical unit tracked by IMEI/serial. */
export function isSerializedItem(item: InvoiceItem): boolean {
  return !item.isCustom && !!(item.inventoryId || imeiFromInvoiceItem(item));
}

/** The stock unit an invoice line points at. */
export function stockIdOf(item: InvoiceItem): string {
  return item.inventoryId || item.id;
}

/** An IMEI/serial line is always exactly one unit. Older invoices could have another quantity typed in. */
export function normalizeInvoiceItem(item: InvoiceItem): InvoiceItem {
  if (!isSerializedItem(item)) return item;
  const imei = imeiFromInvoiceItem(item);
  return { ...item, id: stockIdOf(item), ...(imei ? { imei } : {}), quantity: 1, total: item.unitPrice };
}

/** Returns what is wrong with the phones on an invoice, or null when every IMEI is there once with quantity 1. */
export function serializedItemsError(items: InvoiceItem[]): string | null {
  const phones = items.filter(isSerializedItem);
  if (phones.length > MAX_PHONES_PER_INVOICE) {
    return `An invoice can hold up to ${MAX_PHONES_PER_INVOICE} phones. Split this sale into two invoices.`;
  }
  const seen = new Set<string>();
  for (const item of phones) {
    const label = `${item.productName} (${imeiFromInvoiceItem(item) || 'no IMEI'})`;
    if (Number(item.quantity) !== 1) {
      return `${label} is tracked by IMEI/serial, so its quantity can't be changed. Add another IMEI instead.`;
    }
    if (seen.has(stockIdOf(item))) return `${label} is on the invoice twice.`;
    seen.add(stockIdOf(item));
  }
  return null;
}

export function invoiceItemFromProduct(product: Product): InvoiceItem {
  return {
    id: product.id,
    productName: `${product.brand} ${product.model}`,
    description: [product.imei, product.storage, product.color].filter(Boolean).join(' - '),
    quantity: 1,
    unitPrice: product.price,
    total: product.price,
    isCustom: false,
    inventoryId: product.id,
    imei: product.imei,
  };
}

/** Units with the same key are the same catalog phone. Works for older stock without a catalog link too. */
export function phoneModel(product: Product, catalogById: Map<string, CatalogProduct>): { key: string; name: string } {
  const name = catalogDisplayName((product.catalogId && catalogById.get(product.catalogId)) || product);
  return { key: foldText(name).replace(/\s+/g, ' '), name };
}

export type DisplayLine = {
  key: string;
  name: string; // "Apple iPhone 15 128GB Black"
  detail: string; // extra text for services and custom items
  imeis: string[];
  quantity: number;
  unitPrice: number;
  total: number;
};

/** Lines for the printed invoice: one per phone model and price, listing its IMEIs. */
export function groupItemsForDisplay(items: InvoiceItem[]): DisplayLine[] {
  const lines = new Map<string, DisplayLine>();
  items.forEach((item, index) => {
    const imei = isSerializedItem(item) && Number(item.quantity) === 1 ? imeiFromInvoiceItem(item) : undefined;
    if (!imei) {
      lines.set(`line-${index}`, {
        key: `line-${index}`,
        name: item.productName,
        detail: item.description === 'Custom item' ? '' : item.description || '',
        imeis: [],
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
      });
      return;
    }
    // Descriptions are "IMEI - storage - color"; the IMEI is listed separately
    const specs = (item.description || '').split(' - ').map(part => part.trim()).filter(part => part && part !== imei);
    const name = [item.productName, ...specs].join(' ');
    const key = `phone|${name}|${item.unitPrice}`;
    const line = lines.get(key);
    if (line) {
      line.imeis.push(imei);
      line.quantity += 1;
      line.total += item.total;
    } else {
      lines.set(key, { key, name, detail: '', imeis: [imei], quantity: 1, unitPrice: item.unitPrice, total: item.total });
    }
  });
  return [...lines.values()];
}
