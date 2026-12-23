'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface MoneyInputProps {
  /** undefined shows the placeholder, e.g. "Mixed" when phones on a line have different prices */
  value: number | undefined;
  onChange: (value: number) => void;
  label: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}

/** Dollar amount box. Keeps what is being typed ("12.", "") as is until the box is left. */
export function MoneyInput({ value, onChange, label, placeholder = '0.00', className, disabled, id }: MoneyInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Input
      id={id}
      type="number"
      inputMode="decimal"
      min="0"
      step="0.01"
      value={draft ?? (value === undefined ? '' : String(value))}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={label}
      onFocus={e => e.target.select()}
      onChange={e => {
        setDraft(e.target.value);
        if (e.target.value !== '') onChange(Math.max(0, Number(e.target.value) || 0));
      }}
      onBlur={() => {
        // Clearing the box means zero, except on a mixed-price line where nothing was typed
        if (draft === '' && value !== undefined) onChange(0);
        setDraft(null);
      }}
      className={cn('text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none', className)}
    />
  );
}
