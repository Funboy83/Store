import { cn } from '@/lib/utils';
import type { RepairPaymentMethod } from '@/lib/types';
import { PAYMENT_METHODS } from './job-status';

export function PaymentMethodButtons({ value, onChange }: { value: RepairPaymentMethod; onChange: (value: RepairPaymentMethod) => void }) {
  return (
    <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-4 gap-1 rounded-xl border bg-muted/60 p-1">
      {PAYMENT_METHODS.map(m => (
        <button
          key={m.value}
          type="button"
          role="radio"
          aria-checked={value === m.value}
          onClick={() => onChange(m.value)}
          className={cn(
            'rounded-lg py-2 text-sm font-medium transition-all',
            value === m.value ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
