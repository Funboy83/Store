'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronsUpDown, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { matchScore } from '@/lib/search-utils';

export type QuickPickerItem = {
  id: string;
  name: string;
  phone?: string;
  /** Other text worth searching, such as email or contact person */
  extra?: (string | undefined)[];
  /** Small grey line under the name */
  subtitle?: string;
};

interface QuickPickerProps {
  items: QuickPickerItem[];
  value?: string;
  onChange: (id: string) => void;
  /** Called with whatever the person typed when they choose "Add new" */
  onAddNew?: (typed: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  /** e.g. "customer" or "supplier" */
  noun: string;
  disabled?: boolean;
  allowClear?: boolean;
  className?: string;
  /** Optional custom content for the closed button */
  renderSelected?: (item: QuickPickerItem) => ReactNode;
  id?: string;
}

const MAX_RESULTS = 50;

/**
 * Type-to-search picker for customers and suppliers with an "Add new" shortcut
 * at the bottom, so nobody has to leave the page to create one.
 */
export function QuickPicker({
  items,
  value,
  onChange,
  onAddNew,
  placeholder,
  searchPlaceholder,
  noun,
  disabled,
  allowClear,
  className,
  renderSelected,
  id,
}: QuickPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = items.find(i => i.id === value);

  const results = useMemo(() => {
    const scored = items
      .map(item => ({ item, score: matchScore(query, item) }))
      .filter(r => r.score > 0);
    if (query.trim()) scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
    else scored.sort((a, b) => a.item.name.localeCompare(b.item.name));
    return scored.slice(0, MAX_RESULTS).map(r => r.item);
  }, [items, query]);

  const showAdd = !!onAddNew;
  const optionCount = results.length + (showAdd ? 1 : 0);

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (index: number) => {
    if (index < results.length) {
      onChange(results[index].id);
      setOpen(false);
    } else if (showAdd) {
      const typed = query.trim();
      setOpen(false);
      onAddNew?.(typed);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => (optionCount ? (a + 1) % optionCount : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => (optionCount ? (a - 1 + optionCount) % optionCount : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (optionCount) choose(active);
    }
  };

  return (
    <div className={cn('flex w-full items-center gap-2', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="h-auto min-h-10 min-w-0 flex-1 justify-between px-3 py-2 text-left font-normal"
          >
            <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}>
              {selected ? (renderSelected ? renderSelected(selected) : selected.name) : placeholder ?? `Search ${noun}...`}
            </span>
            {allowClear && selected && !disabled ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label={`Clear ${noun}`}
                className="ml-2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                onPointerDown={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange('');
                }}
              >
                <X className="h-4 w-4" />
              </span>
            ) : (
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[280px] p-0" align="start">
          <div className="flex items-center border-b px-3">
            <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder ?? `Type a name or phone number`}
              className="flex h-11 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground"
              aria-label={`Search ${noun}`}
            />
          </div>
          <div ref={listRef} role="listbox" className="max-h-72 overflow-y-auto p-1">
            {results.length === 0 && (
              <p className="px-3 py-4 text-center text-sm text-muted-foreground">
                {items.length === 0 ? `No ${noun}s yet.` : `No ${noun} matches "${query}".`}
              </p>
            )}
            {results.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={item.id === value}
                data-index={index}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(index)}
                className={cn(
                  'flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm',
                  index === active && 'bg-accent text-accent-foreground'
                )}
              >
                <Check className={cn('mt-0.5 h-4 w-4 shrink-0', item.id === value ? 'opacity-100' : 'opacity-0')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.name}</span>
                  {item.subtitle && <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span>}
                </span>
              </button>
            ))}
            {showAdd && (
              <button
                type="button"
                data-index={results.length}
                onMouseEnter={() => setActive(results.length)}
                onClick={() => choose(results.length)}
                className={cn(
                  'mt-1 flex w-full items-center gap-2 rounded-sm border-t px-2 py-2 text-left text-sm font-medium text-primary',
                  active === results.length && 'bg-accent'
                )}
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {query.trim() ? `Add new ${noun} "${query.trim()}"` : `Add new ${noun}`}
                </span>
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {onAddNew && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0"
          disabled={disabled}
          onClick={() => onAddNew('')}
          title={`Add new ${noun}`}
        >
          <Plus className="h-4 w-4" />
          <span className="sr-only">Add new {noun}</span>
        </Button>
      )}
    </div>
  );
}
