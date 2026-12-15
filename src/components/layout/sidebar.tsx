'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '../logo';
import { navGroups, quickActions, isNavItemActive, type NavGroup, type QuickAction } from './nav-config';

interface MainSidebarProps {
  isCollapsed: boolean;
  /** Called after a link is clicked (closes the mobile drawer) */
  onNavigate?: () => void;
  className?: string;
}

const toneClasses: Record<QuickAction['tone'], string> = {
  indigo: 'bg-indigo-500 hover:bg-indigo-400 text-white shadow-indigo-500/30',
  emerald: 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300',
  amber: 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300',
};

export function MainSidebar({ isCollapsed, onNavigate, className }: MainSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      className={cn(
        'flex h-full flex-col bg-[hsl(var(--sidebar-background))] text-[hsl(var(--sidebar-foreground))] transition-[width] duration-300 ease-in-out',
        isCollapsed ? 'w-[76px]' : 'w-64',
        className
      )}
    >
      <div className={cn('flex h-16 flex-shrink-0 items-center', isCollapsed ? 'justify-center px-2' : 'px-5')}>
        <Link href="/dashboard" onClick={onNavigate} aria-label="CellSmart home">
          <Logo isCollapsed={isCollapsed} />
        </Link>
      </div>

      {/* The three fast flows */}
      <div className={cn('flex-shrink-0 pb-3', isCollapsed ? 'px-3 space-y-2' : 'px-4 space-y-2')}>
        {quickActions.map((action) => {
          const active = pathname.startsWith(action.href);
          return (
            <Link
              key={action.href}
              href={action.href}
              onClick={onNavigate}
              title={action.longLabel}
              className={cn(
                'group flex items-center rounded-xl font-semibold transition-all',
                isCollapsed ? 'h-11 justify-center' : 'h-11 gap-3 px-3.5 text-sm',
                action.tone === 'indigo' && 'shadow-lg',
                toneClasses[action.tone],
                active && 'ring-2 ring-white/40'
              )}
            >
              <action.icon className="h-5 w-5 shrink-0" />
              {!isCollapsed && <span className="flex-1">{action.longLabel}</span>}
            </Link>
          );
        })}
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto overflow-x-hidden px-3 pb-6">
        {navGroups.map((group) => (
          <SidebarGroup
            key={group.id}
            group={group}
            pathname={pathname}
            isCollapsed={isCollapsed}
            onNavigate={onNavigate}
          />
        ))}
      </nav>
    </aside>
  );
}

function SidebarGroup({
  group,
  pathname,
  isCollapsed,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  isCollapsed: boolean;
  onNavigate?: () => void;
}) {
  const hasActive = group.items.some((item) => isNavItemActive(item, pathname));
  const [open, setOpen] = useState(!group.collapsible || hasActive);
  const showItems = isCollapsed || open;

  return (
    <div className="mt-4 first:mt-1">
      {isCollapsed ? (
        <div className="mx-auto mb-2 h-px w-8 bg-[hsl(var(--sidebar-border))]" />
      ) : group.collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mb-1 flex w-full items-center justify-between rounded-md px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-300"
          aria-expanded={open}
        >
          {group.label}
          <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} />
        </button>
      ) : (
        <div className="mb-1 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {group.label}
        </div>
      )}

      {showItems && (
        <div className="space-y-0.5">
          {group.items.map((item) => {
            const active = isNavItemActive(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex items-center rounded-lg text-sm font-medium transition-colors',
                  isCollapsed ? 'h-10 justify-center' : 'h-9 gap-3 px-3',
                  active
                    ? 'bg-[hsl(var(--sidebar-accent))] text-white'
                    : 'hover:bg-[hsl(var(--sidebar-accent))]/60 hover:text-white'
                )}
              >
                {active && !isCollapsed && (
                  <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-indigo-400" />
                )}
                <item.icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-indigo-300' : 'text-slate-400')} />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
