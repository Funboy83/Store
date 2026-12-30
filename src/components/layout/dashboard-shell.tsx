'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutGrid, Menu } from 'lucide-react';
import { MainSidebar } from '@/components/layout/sidebar';
import { Header } from '@/components/layout/header';
import { quickActions, normalizePath } from '@/components/layout/nav-config';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { UnsavedChangesProvider } from '@/components/shared/unsaved-changes';
import { ConfirmChangeHost } from '@/components/shared/confirm-change';
import { cn } from '@/lib/utils';
// import { ProtectedRoute } from '@/components/auth/protected-route'; // Commented out for development

const COLLAPSE_KEY = 'cellsmart.sidebarCollapsed';

export function DashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Remember the desktop sidebar choice between visits
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsSidebarCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
  }, []);

  // Close the mobile drawer when the page changes
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleSidebar = useCallback(() => {
    if (isMobile) {
      setMobileOpen((v) => !v);
      return;
    }
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      return next;
    });
  }, [isMobile]);

  return (
    <UnsavedChangesProvider>
    <ConfirmChangeHost />
    <div className="flex h-screen bg-app-bg">
      {/* Desktop sidebar */}
      <MainSidebar isCollapsed={isSidebarCollapsed} className="hidden md:flex" />

      {/* Mobile drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 border-0 p-0 [&>button]:text-white">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <MainSidebar isCollapsed={false} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onToggleSidebar={toggleSidebar} isSidebarCollapsed={isSidebarCollapsed} isMobile={isMobile} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-6 pb-28 sm:px-6 lg:px-8 md:pb-8">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile bottom bar: the three fast flows always one tap away */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <Link
          href="/dashboard"
          className={cn('flex flex-col items-center gap-1 py-2 text-[11px] font-medium', normalizePath(pathname) === '/dashboard' ? 'text-primary' : 'text-muted-foreground')}
        >
          <LayoutGrid className="h-5 w-5" />
          Home
        </Link>
        {quickActions.map((action) => {
          const active = pathname.startsWith(action.href);
          const primary = action.tone === 'indigo';
          return (
            <Link
              key={action.href}
              href={action.href}
              className={cn(
                'flex flex-col items-center gap-1 py-2 text-[11px] font-medium',
                active ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              <span
                className={cn(
                  'flex items-center justify-center rounded-full',
                  primary ? '-mt-5 h-12 w-12 bg-primary text-primary-foreground shadow-lg shadow-primary/30' : 'h-5 w-5'
                )}
              >
                <action.icon className={primary ? 'h-6 w-6' : 'h-5 w-5'} />
              </span>
              {action.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground"
        >
          <Menu className="h-5 w-5" />
          More
        </button>
      </nav>
    </div>
    </UnsavedChangesProvider>
  );
}
