'use client';

import { useEffect, useMemo, useState } from 'react';
import { ScanBarcode } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cn, formatMoney } from '@/lib/utils';
import { foldText } from '@/lib/search-utils';
import { normalizeImei, splitCodes } from '@/lib/imei';
import type { Product } from '@/lib/types';

interface ImeiPickerProps {
  /** Phone model name shown as the title */
  name: string;
  /** Units of this model that can be sold, including the ones already on the invoice */
  units: Product[];
  /** Units already on the invoice; they start ticked */
  selectedIds: string[];
  onApply: (ids: string[]) => void;
  onClose: () => void;
}

/** Tick one, many or all IMEIs of one phone model. Scanning an IMEI ticks it. */
export function ImeiPicker({ name, units, selectedIds, onApply, onClose }: ImeiPickerProps) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(selectedIds));
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (query) setMessage(null);
  }, [query]);

  const shown = useMemo(() => {
    const code = normalizeImei(query);
    const text = foldText(query);
    if (!text) return units;
    return units.filter(
      u =>
        (code && normalizeImei(u.imei).includes(code)) ||
        foldText([u.grade, u.condition, u.carrier].join(' ')).includes(text)
    );
  }, [units, query]);

  const shownPicked = shown.filter(u => picked.has(u.id)).length;
  const allShown = shown.length > 0 && shownPicked === shown.length;
  const hasChanges = picked.size !== selectedIds.length || selectedIds.some(id => !picked.has(id));
  const pickedUnits = units.filter(u => picked.has(u.id));

  const setMany = (ids: string[], on: boolean) =>
    setPicked(prev => {
      const next = new Set(prev);
      ids.forEach(id => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  /** Ticks scanned, typed or pasted IMEIs. */
  const tickCodes = (text: string) => {
    if (!text.trim()) return;
    const byImei = new Map(units.map(u => [normalizeImei(u.imei), u]));
    const whole = byImei.get(normalizeImei(text));
    const codes = whole ? [normalizeImei(text)] : splitCodes(text);
    const found = codes.map(c => byImei.get(c)).filter(Boolean) as Product[];
    const missing = codes.filter(c => !byImei.has(c));
    // Typing the last digits is enough when only one phone matches
    if (found.length === 0 && shown.length === 1) {
      found.push(shown[0]);
      missing.length = 0;
    }
    if (found.length === 0) {
      setMessage({ ok: false, text: shown.length > 1 ? `${shown.length} phones match. Tick the ones you want.` : `${text.trim()} isn't in stock for this model.` });
      return;
    }
    setMany(found.map(u => u.id), true);
    setQuery('');
    setMessage(
      missing.length
        ? { ok: false, text: `Ticked ${found.length}. Not in stock for this model: ${missing.join(', ')}` }
        : { ok: true, text: found.length === 1 ? `Ticked ${found[0].imei}` : `Ticked ${found.length} phones` }
    );
  };

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="flex max-h-[85vh] max-w-xl flex-col gap-3" confirmClose={hasChanges}>
        <DialogHeader>
          <DialogTitle className="pr-6">{name}</DialogTitle>
          <DialogDescription>Tick the IMEIs to sell, or scan them one after another.</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                tickCodes(query);
              }
            }}
            onPaste={e => {
              const text = e.clipboardData.getData('text');
              if (splitCodes(text).length > 1) {
                e.preventDefault();
                tickCodes(text);
              }
            }}
            placeholder="Scan IMEI, or type the last digits"
            aria-label="Scan or search IMEI"
            className="pl-9"
          />
        </div>
        {message && (
          <p role="status" className={cn('text-sm', message.ok ? 'text-success' : 'text-destructive')}>{message.text}</p>
        )}

        <label className="flex cursor-pointer items-center gap-3 rounded-md bg-muted/60 px-3 py-2 text-sm font-medium">
          <Checkbox
            checked={allShown ? true : shownPicked > 0 ? 'indeterminate' : false}
            onCheckedChange={() => setMany(shown.map(u => u.id), !allShown)}
            disabled={shown.length === 0}
            aria-label="Select all"
          />
          {query.trim() ? `Select all ${shown.length} shown` : `Select all ${units.length}`}
        </label>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {shown.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No phone of this model matches &quot;{query}&quot;.</p>
          )}
          {shown.map(unit => (
            <label
              key={unit.id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-muted/50',
                picked.has(unit.id) && 'bg-primary/5'
              )}
            >
              <Checkbox checked={picked.has(unit.id)} onCheckedChange={on => setMany([unit.id], on === true)} aria-label={unit.imei} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono">{unit.imei}</span>
                <span className="block truncate text-xs text-muted-foreground">{unitDetails(unit)}</span>
              </span>
              <span className="tabular-nums">{formatMoney(unit.price)}</span>
            </label>
          ))}
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="text-sm text-muted-foreground">
            {picked.size} of {units.length} picked · {formatMoney(pickedUnits.reduce((sum, u) => sum + u.price, 0))}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={() => onApply([...picked])} disabled={picked.size === 0 && selectedIds.length === 0}>
              {picked.size === 0 && selectedIds.length > 0 ? 'Remove from invoice' : `Use ${picked.size} phone${picked.size === 1 ? '' : 's'}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** e.g. "Grade A · Used · Battery 90%" */
export function unitDetails(unit: Product): string {
  return [
    unit.grade && (/^grade/i.test(unit.grade) ? unit.grade : `Grade ${unit.grade}`),
    unit.condition,
    unit.battery ? `Battery ${unit.battery}%` : '',
  ].filter(Boolean).join(' · ');
}
