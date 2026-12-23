'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Menu, LogOut, ScanBarcode, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useConfirmLeave } from '@/components/shared/unsaved-changes';
import { getPageTitle } from './nav-config';
// import { useAuth } from '@/lib/auth-context'; // Commented out for development

interface HeaderProps {
  onToggleSidebar: () => void;
  isSidebarCollapsed?: boolean;
  isMobile?: boolean;
}

export function Header({ onToggleSidebar, isSidebarCollapsed, isMobile }: HeaderProps) {
  // const { user, logout } = useAuth(); // Commented out for development
  const pathname = usePathname();
  const router = useRouter();
  const confirmLeave = useConfirmLeave();
  const scanRef = useRef<HTMLInputElement>(null);
  const [scan, setScan] = useState('');

  // Mock user data for development
  const mockUser = {
    displayName: 'John Doe',
    email: 'john@example.com',
  };

  const handleLogout = () => {
    // Mock logout for development
    alert('Logout clicked - functionality bypassed for development');
  };

  // Press "/" anywhere to jump to the scan box (like a scanner-ready search)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        scanRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = scan.trim();
    if (!value) return;
    confirmLeave(() => {
      router.push(`/dashboard/inventory/lookup?imei=${encodeURIComponent(value)}`);
      setScan('');
    });
    scanRef.current?.blur();
  };

  const ToggleIcon = isMobile ? Menu : isSidebarCollapsed ? PanelLeftOpen : PanelLeftClose;
  const initials = (mockUser.displayName || mockUser.email || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-16 flex-shrink-0 items-center gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur-md sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        onClick={onToggleSidebar}
        className="-ml-1 h-9 w-9 text-muted-foreground"
      >
        <ToggleIcon className="h-5 w-5" />
        <span className="sr-only">Toggle sidebar</span>
      </Button>

      <h1 className="hidden truncate text-base font-semibold text-foreground lg:block lg:min-w-[10rem]">
        {getPageTitle(pathname)}
      </h1>

      <form onSubmit={onScanSubmit} className="relative w-full max-w-xl flex-1 lg:ml-4">
        <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
        <input
          ref={scanRef}
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          placeholder="Scan or type IMEI / serial…"
          aria-label="Look up IMEI or serial"
          className="h-10 w-full rounded-xl border border-input bg-muted/60 pl-10 pr-10 text-sm transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-background focus:outline-none focus:ring-4 focus:ring-ring/15"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border bg-background px-1.5 font-mono text-[11px] text-muted-foreground sm:block">
          /
        </kbd>
      </form>


      <div className="ml-auto" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account menu">
            <Avatar className="h-9 w-9">
              <AvatarFallback className="bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-semibold text-white">
                {initials}
              </AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="text-sm font-medium">{mockUser.displayName}</div>
            <div className="text-xs text-muted-foreground">{mockUser.email}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/dashboard/settings">Settings</Link>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
            <LogOut className="mr-2 h-4 w-4" />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
