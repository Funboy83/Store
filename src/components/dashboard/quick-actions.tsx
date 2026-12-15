import Link from 'next/link';
import { ArrowRight, ScanSearch, ScanLine, ClipboardList, Hammer } from 'lucide-react';
import { quickActions, type QuickAction } from '@/components/layout/nav-config';
import { cn } from '@/lib/utils';

const tone: Record<QuickAction['tone'], { card: string; icon: string }> = {
  indigo: {
    card: 'bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25 hover:shadow-xl hover:shadow-indigo-500/30',
    icon: 'bg-white/15 text-white ring-white/20',
  },
  emerald: {
    card: 'bg-card text-foreground border border-border/80 shadow-soft hover:border-emerald-300 hover:shadow-lift',
    icon: 'bg-emerald-50 text-emerald-600 ring-emerald-600/10',
  },
  amber: {
    card: 'bg-card text-foreground border border-border/80 shadow-soft hover:border-amber-300 hover:shadow-lift',
    icon: 'bg-amber-50 text-amber-600 ring-amber-600/10',
  },
};

const shortcuts = [
  { href: '/dashboard/inventory/lookup', label: 'IMEI lookup', icon: ScanSearch },
  { href: '/dashboard/inventory/stock-count', label: 'Stock count', icon: ScanLine },
  { href: '/dashboard/inventory/receipts', label: 'Receipts', icon: ClipboardList },
  { href: '/dashboard/repairs', label: 'Repair board', icon: Hammer },
];

/** Big, thumb-friendly buttons for the store's three everyday jobs. */
export function QuickActions() {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        {quickActions.map((action) => {
          const t = tone[action.tone];
          const primary = action.tone === 'indigo';
          return (
            <Link
              key={action.href}
              href={action.href}
              className={cn('group relative flex items-center gap-4 overflow-hidden rounded-2xl p-5 transition-all hover:-translate-y-0.5', t.card)}
            >
              <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset', t.icon)}>
                <action.icon className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-base font-semibold">{action.longLabel}</div>
                <div className={cn('text-sm', primary ? 'text-indigo-100' : 'text-muted-foreground')}>{action.description}</div>
              </div>
              <ArrowRight className={cn('h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1', primary ? 'text-white/80' : 'text-muted-foreground')} />
            </Link>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        {shortcuts.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card px-3.5 py-1.5 text-sm font-medium text-muted-foreground shadow-soft transition-colors hover:border-primary/30 hover:text-primary"
          >
            <s.icon className="h-4 w-4" />
            {s.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
