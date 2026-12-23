'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanBarcode, Smartphone } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn, formatMoney } from '@/lib/utils';
import { matchScore } from '@/lib/search-utils';
import { normalizeImei, splitCodes } from '@/lib/imei';
import type { Product } from '@/lib/types';
import type { ScanResult } from './phone-line';

export type SaleModel = { key: string; name: string; codes: string[]; units: Product[] };

type Suggestion =
  | { type: 'model'; id: string; model: SaleModel }
  | { type: 'unit'; id: string; model: SaleModel; unit: Product };

interface SaleSearchProps {
  /** Phone models with units that can still be added */
  models: SaleModel[];
  /** Handles an exact code. Returns null when the text is not a known IMEI, UPC or part number. */
  onCode: (text: string) => ScanResult | null;
  onPickModel: (model: SaleModel) => ScanResult | null;
  onPickUnit: (unit: Product) => ScanResult;
}

const MAX_MODELS = 8;
const MAX_UNITS = 6;

/** The one box to start a sale from: scan an IMEI or box UPC, or type a model name or the last IMEI digits. */
export function SaleSearch({ models, onCode, onPickModel, onPickUnit }: SaleSearchProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const [message, setMessage] = useState<ScanResult | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!query.trim()) return [];
    const byModel: Suggestion[] = models
      .map(model => ({ model, score: matchScore(query, { name: model.name, extra: model.codes }) }))
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score || a.model.name.localeCompare(b.model.name))
      .slice(0, MAX_MODELS)
      .map(({ model }) => ({ type: 'model', id: model.key, model }));
    const code = normalizeImei(query);
    const byImei: Suggestion[] = [];
    if (code.length >= 3 && /\d/.test(code)) {
      for (const model of models) {
        for (const unit of model.units) {
          if (byImei.length < MAX_UNITS && normalizeImei(unit.imei).includes(code)) {
            byImei.push({ type: 'unit', id: unit.id, model, unit });
          }
        }
      }
    }
    return [...byModel, ...byImei];
  }, [models, query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const finish = (result: ScanResult | null) => {
    setMessage(result);
    setQuery('');
  };

  const choose = (s: Suggestion) => finish(s.type === 'model' ? onPickModel(s.model) : onPickUnit(s.unit));

  const submit = (text: string) => {
    if (!text.trim()) return;
    const result = onCode(text);
    if (result) finish(result);
    else if (suggestions[active] && text === query) choose(suggestions[active]);
    else finish({ ok: false, text: `Nothing in stock matches "${text.trim()}".` });
  };

  const open = focused && suggestions.length > 0;

  return (
    <div className="space-y-2">
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={query}
          role="combobox"
          aria-expanded={open}
          aria-controls="sale-search-list"
          aria-label="Scan IMEI or box, or search a phone"
          autoComplete="off"
          placeholder="Scan IMEI or box, or type a phone model"
          className="h-12 pl-10 text-base"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={e => {
            setQuery(e.target.value);
            setMessage(null);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit(query);
            } else if (e.key === 'ArrowDown' && suggestions.length) {
              e.preventDefault();
              setActive(a => (a + 1) % suggestions.length);
            } else if (e.key === 'ArrowUp' && suggestions.length) {
              e.preventDefault();
              setActive(a => (a - 1 + suggestions.length) % suggestions.length);
            } else if (e.key === 'Escape') {
              setQuery('');
            }
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text');
            // A pasted list of IMEIs goes straight in; "iPhone 15 Pro" stays as a search
            if (/[\n,;]/.test(text.trim()) && splitCodes(text).length > 1) {
              e.preventDefault();
              submit(text);
            }
          }}
        />
        {open && (
          <div
            ref={listRef}
            id="sale-search-list"
            role="listbox"
            className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-md border bg-popover p-1 shadow-lg"
          >
            {suggestions.map((s, index) => (
              <button
                key={`${s.type}-${s.id}`}
                type="button"
                role="option"
                aria-selected={index === active}
                data-index={index}
                // Keep the cursor in the box so the next scan works
                onMouseDown={e => e.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(s)}
                className={cn('flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left text-sm', index === active && 'bg-accent text-accent-foreground')}
              >
                {s.type === 'model' ? <Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ScanBarcode className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate font-medium', s.type === 'unit' && 'font-mono')}>{s.type === 'model' ? s.model.name : s.unit.imei}</span>
                  {s.type === 'unit' && <span className="block truncate text-xs text-muted-foreground">{s.model.name}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {s.type === 'model' ? `${s.model.units.length} in stock` : formatMoney(s.unit.price)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {message && (
        <p role="status" className={cn('text-sm font-medium', message.ok ? 'text-success' : 'text-destructive')}>{message.text}</p>
      )}
    </div>
  );
}
