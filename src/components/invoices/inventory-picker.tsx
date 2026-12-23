"use client";

import { useMemo, useState } from 'react';
import { ScanBarcode, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type { Product } from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';
import { foldText } from '@/lib/search-utils';
import { normalizeImei, splitCodes } from '@/lib/imei';
import { unitDetails } from './imei-picker';

interface InventoryPickerProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  inventory: Product[];
  onAddItems: (selectedProducts: Product[]) => void;
}

const FILTERS = [
  { field: 'brand', label: 'Brand' },
  { field: 'model', label: 'Model' },
  { field: 'storage', label: 'Storage' },
  { field: 'color', label: 'Color' },
  { field: 'grade', label: 'Grade' },
  { field: 'condition', label: 'Condition' },
] as const;
type Filters = Partial<Record<(typeof FILTERS)[number]['field'], string>>;

const PAGE = 100;

/** Pop-up to tick phones from the whole stock, with search and filters. */
export function InventoryPicker({ isOpen, onOpenChange, inventory, onAddItems }: InventoryPickerProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      {isOpen && <PickerContent inventory={inventory} onAddItems={onAddItems} onCancel={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function PickerContent({
  inventory,
  onAddItems,
  onCancel,
}: {
  inventory: Product[];
  onAddItems: (selectedProducts: Product[]) => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const [limit, setLimit] = useState(PAGE);

  const sorted = useMemo(() => {
    const name = (p: Product) => [p.brand, p.model, p.storage, p.color, p.imei].join(' ');
    return [...inventory].sort((a, b) => name(a).localeCompare(name(b), undefined, { numeric: true }));
  }, [inventory]);

  const searched = useMemo(() => {
    const words = foldText(query).split(/\s+/).filter(Boolean);
    const code = normalizeImei(query);
    if (words.length === 0) return sorted;
    return sorted.filter(p => {
      if (code && normalizeImei(p.imei).includes(code)) return true;
      const text = foldText([p.brand, p.model, p.storage, p.color, p.grade, p.condition, p.carrier, p.supplierName, p.imei].join(' '));
      return words.every(w => text.includes(w));
    });
  }, [sorted, query]);

  const matches = (p: Product, except?: string) =>
    FILTERS.every(({ field }) => field === except || !filters[field] || p[field] === filters[field]);

  const shown = searched.filter(p => matches(p));
  const pickedPhones = sorted.filter(p => picked.has(p.id));
  const shownPicked = shown.filter(p => picked.has(p.id)).length;
  const allShown = shown.length > 0 && shownPicked === shown.length;
  const isFiltered = !!query || Object.values(filters).some(Boolean);

  const setMany = (ids: string[], on: boolean) =>
    setPicked(prev => {
      const next = new Set(prev);
      ids.forEach(id => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  /** Enter after a scan ticks that phone, so several can be scanned in a row. */
  const tickFromSearch = () => {
    if (!query.trim()) return;
    const codes = new Set([normalizeImei(query), ...splitCodes(query)]);
    let found = inventory.filter(p => codes.has(normalizeImei(p.imei)));
    if (found.length === 0 && shown.length === 1) found = shown;
    if (found.length === 0) return;
    setMany(found.map(p => p.id), true);
    setQuery('');
  };

  return (
    <DialogContent className="flex h-[90dvh] max-w-3xl flex-col gap-3 p-4 sm:p-6" confirmClose={picked.size > 0}>
      <DialogHeader>
        <DialogTitle>Add phones from stock</DialogTitle>
        <DialogDescription>Tick the phones to add, or scan their IMEIs.</DialogDescription>
      </DialogHeader>

      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              tickFromSearch();
            }
          }}
          placeholder="Search model, color, IMEI..."
          aria-label="Search stock"
          className="pl-9"
        />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {FILTERS.map(({ field, label }) => {
          // Only offer values that still exist with the other filters on
          const options = [...new Set(searched.filter(p => matches(p, field)).map(p => p[field]).filter(Boolean))].sort((a, b) =>
            a.localeCompare(b, undefined, { numeric: true })
          );
          const value = filters[field] ?? '';
          if (value && !options.includes(value)) options.unshift(value);
          return (
            <select
              key={field}
              value={value}
              aria-label={label}
              onChange={e => {
                setFilters(prev => ({ ...prev, [field]: e.target.value }));
                setLimit(PAGE);
              }}
              className={cn(
                'h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring',
                value ? 'border-primary font-medium' : 'text-muted-foreground'
              )}
            >
              <option value="">{label}</option>
              {options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          );
        })}
      </div>

      <div className="flex items-center gap-3 rounded-md bg-muted/60 px-3 py-2 text-sm">
        <label className="flex flex-1 cursor-pointer items-center gap-3 font-medium">
          <Checkbox
            checked={allShown ? true : shownPicked > 0 ? 'indeterminate' : false}
            onCheckedChange={() => setMany(shown.map(p => p.id), !allShown)}
            disabled={shown.length === 0}
            aria-label="Select all shown"
          />
          Select all {shown.length}{isFiltered ? ' shown' : ''}
        </label>
        {isFiltered && (
          <button
            type="button"
            className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setQuery('');
              setFilters({});
            }}
          >
            <X className="h-3.5 w-3.5" /> Clear filters
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-md border" data-testid="stock-list">
        {shown.length === 0 && (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {inventory.length === 0 ? 'No phones in stock to add.' : 'No phone matches. Try clearing the filters.'}
          </p>
        )}
        {shown.slice(0, limit).map(p => (
          <label
            key={p.id}
            className={cn('flex cursor-pointer items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0 hover:bg-muted/50', picked.has(p.id) && 'bg-primary/5')}
          >
            <Checkbox checked={picked.has(p.id)} onCheckedChange={on => setMany([p.id], on === true)} aria-label={p.imei} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{[p.brand, p.model, p.storage, p.color].filter(Boolean).join(' ')}</span>
              <span className="block truncate text-xs text-muted-foreground">
                <span className="font-mono text-foreground">{p.imei}</span> · {unitDetails(p)}
              </span>
            </span>
            <span className="shrink-0 tabular-nums">{formatMoney(p.price)}</span>
          </label>
        ))}
        {shown.length > limit && (
          <Button variant="ghost" className="w-full rounded-none" onClick={() => setLimit(l => l + PAGE)}>
            Show more ({shown.length - limit} left)
          </Button>
        )}
      </div>

      <DialogFooter className="items-center gap-2 sm:justify-between">
        <span className="text-sm text-muted-foreground">
          {picked.size} picked · {formatMoney(pickedPhones.reduce((sum, p) => sum + p.price, 0))}
        </span>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button onClick={() => onAddItems(pickedPhones)} disabled={pickedPhones.length === 0}>
            Add {pickedPhones.length || ''} phone{pickedPhones.length === 1 ? '' : 's'}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
