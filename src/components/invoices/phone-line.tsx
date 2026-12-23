'use client';

import { useState } from 'react';
import { ListChecks, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn, formatMoney } from '@/lib/utils';
import { imeiFromInvoiceItem, splitCodes } from '@/lib/imei';
import type { InvoiceItem, Product } from '@/lib/types';
import { MoneyInput } from './money-input';
import { unitDetails } from './imei-picker';

export type PhoneGroup = {
  key: string;
  name: string;
  items: InvoiceItem[];
  /** Units of this model still in stock and not on the invoice */
  available: Product[];
};

export type ScanResult = { ok: boolean; text: string };

interface PhoneLineProps {
  group: PhoneGroup;
  inventoryById: Map<string, Product>;
  onScan: (text: string) => ScanResult;
  onPickImeis: () => void;
  onAddAll: () => void;
  onRemoveItem: (id: string) => void;
  onRemoveLine: () => void;
  onPriceAll: (price: number) => void;
  onPriceOne: (id: string, price: number) => void;
}

/** One phone model on the invoice with its IMEIs. The quantity is the number of IMEIs and can't be typed. */
export function PhoneLine({
  group,
  inventoryById,
  onScan,
  onPickImeis,
  onAddAll,
  onRemoveItem,
  onRemoveLine,
  onPriceAll,
  onPriceOne,
}: PhoneLineProps) {
  const [scan, setScan] = useState('');
  const [message, setMessage] = useState<ScanResult | null>(null);

  const { items, available } = group;
  const samePrice = items.every(i => i.unitPrice === items[0].unitPrice);
  const total = items.reduce((sum, i) => sum + i.total, 0);

  const submit = (text: string) => {
    if (!text.trim()) return;
    const result = onScan(text);
    setMessage(result);
    if (result.ok) setScan('');
  };

  return (
    <div className="rounded-lg border bg-card" data-testid="phone-line">
      <div className="flex flex-wrap items-end gap-x-2 gap-y-3 p-3 sm:gap-x-4">
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <p className="font-medium leading-snug">{group.name}</p>
          <p className="text-xs text-muted-foreground">
            {available.length > 0 ? `${available.length} more in stock` : 'No more in stock'}
          </p>
        </div>
        <div className="text-center">
          <p className="text-xs text-muted-foreground">Qty</p>
          <p
            className="flex h-9 min-w-10 items-center justify-center text-base font-semibold tabular-nums"
            title="Quantity follows the number of IMEIs. Add or remove an IMEI to change it."
            aria-label={`Quantity ${items.length}, one per IMEI`}
          >
            {items.length}
          </p>
        </div>
        <div className="w-24 sm:w-28">
          <p className="mb-0.5 text-xs text-muted-foreground">Price each</p>
          <MoneyInput
            value={samePrice ? items[0].unitPrice : undefined}
            onChange={onPriceAll}
            placeholder="Mixed"
            label={`Price each for ${group.name}`}
            className="h-9"
          />
        </div>
        <div className="ml-auto text-right sm:ml-0 sm:w-24">
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="flex h-9 items-center justify-end font-semibold tabular-nums">{formatMoney(total)}</p>
        </div>
        <Button variant="ghost" size="icon" className="h-9 w-9" onClick={onRemoveLine} aria-label={`Remove ${group.name}`}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <ul className="max-h-72 divide-y overflow-y-auto border-t">
        {items.map((item, index) => {
          const unit = inventoryById.get(item.id);
          const imei = imeiFromInvoiceItem(item) || 'No IMEI';
          return (
            <li key={item.id} className="flex items-center gap-2 px-2 py-1 text-sm sm:gap-3 sm:px-3">
              <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                <span className="block truncate font-mono">{imei}</span>
                {unit && <span className="block truncate text-xs text-muted-foreground">{unitDetails(unit)}</span>}
              </span>
              <MoneyInput
                value={item.unitPrice}
                onChange={price => onPriceOne(item.id, price)}
                label={`Price of ${imei}`}
                className="h-8 w-20 px-2 sm:w-24 sm:px-3"
              />
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onRemoveItem(item.id)} aria-label={`Remove ${imei}`}>
                <X className="h-4 w-4" />
              </Button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 p-2">
        <Input
          value={scan}
          onChange={e => {
            setScan(e.target.value);
            setMessage(null);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit(scan);
            }
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text');
            if (splitCodes(text).length > 1) {
              e.preventDefault();
              submit(text);
            }
          }}
          placeholder="Scan or type another IMEI, then Enter"
          aria-label={`Add IMEI to ${group.name}`}
          className="h-9 min-w-0 flex-1 basis-56 bg-background font-mono text-sm placeholder:font-sans"
        />
        <Button variant="outline" size="sm" className="h-9" onClick={onPickImeis}>
          <ListChecks className="mr-2 h-4 w-4" /> Pick IMEIs
        </Button>
        {available.length > 0 && (
          <Button variant="ghost" size="sm" className="h-9" onClick={onAddAll}>
            {available.length === 1 ? 'Add last one' : `Add all ${available.length}`}
          </Button>
        )}
        {message && (
          <p role="status" className={cn('basis-full px-1 text-sm', message.ok ? 'text-success' : 'text-destructive')}>{message.text}</p>
        )}
      </div>
    </div>
  );
}
