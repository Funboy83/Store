import {
  LayoutGrid,
  ReceiptText,
  Users,
  Truck,
  Landmark,
  ShieldCheck,
  ArrowLeftRight,
  FileMinus,
  Smartphone,
  FolderOpen,
  PackagePlus,
  ClipboardList,
  ScanSearch,
  ScanLine,
  Package,
  Boxes,
  Wrench,
  Hammer,
  UserRound,
  RefreshCw,
  Tags,
  SlidersHorizontal,
  Settings,
  Trash2,
  Bug,
  Printer,
  Database,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Extra path prefixes that should mark this item active */
  match?: string[];
  /** Paths under this item's href that belong to another item */
  exclude?: string[];
};

export type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
  /** Collapsed by default unless one of its items is active */
  collapsible?: boolean;
};

/** The three things the store does all day. Shown as big buttons everywhere. */
export const quickActions = [
  {
    href: '/dashboard/invoices/create',
    label: 'Sell',
    longLabel: 'Sell a phone',
    description: 'Scan IMEI or UPC and take payment',
    icon: ShoppingCart,
    shortcut: 'S',
    tone: 'indigo',
  },
  {
    href: '/dashboard/inventory/receive',
    label: 'Add phones',
    longLabel: 'Add phones to stock',
    description: 'Scan IMEIs from a supplier box',
    icon: PackagePlus,
    shortcut: 'A',
    tone: 'emerald',
  },
  {
    href: '/dashboard/jobs/new',
    label: 'New repair',
    longLabel: 'New repair job',
    description: 'Check in a device for repair',
    icon: Wrench,
    shortcut: 'R',
    tone: 'amber',
  },
] as const;

export type QuickAction = (typeof quickActions)[number];

export const navGroups: NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutGrid }],
  },
  {
    id: 'sales',
    label: 'Sales',
    items: [
      { href: '/dashboard/invoices', label: 'Invoices', icon: ReceiptText, exclude: ['/dashboard/invoices/create'] },
      { href: '/dashboard/customers', label: 'Customers', icon: Users },
      { href: '/dashboard/refund-exchange', label: 'Refund & Exchange', icon: ArrowLeftRight },
      { href: '/dashboard/credit-notes', label: 'Credit Notes', icon: FileMinus },
      { href: '/dashboard/warranties', label: 'Warranties', icon: ShieldCheck },
    ],
  },
  {
    id: 'phones',
    label: 'Phones & Stock',
    items: [
      {
        href: '/dashboard/inventory',
        label: 'Phones in Stock',
        icon: Smartphone,
        exclude: [
          '/dashboard/inventory/receive',
          '/dashboard/inventory/receipts',
          '/dashboard/inventory/lookup',
          '/dashboard/inventory/stock-count',
        ],
      },
      { href: '/dashboard/catalog', label: 'Phone Catalog', icon: FolderOpen },
      { href: '/dashboard/inventory/receipts', label: 'Purchase Receipts', icon: ClipboardList },
      { href: '/dashboard/inventory/lookup', label: 'IMEI Lookup', icon: ScanSearch },
      { href: '/dashboard/inventory/stock-count', label: 'Stock Count', icon: ScanLine },
      { href: '/dashboard/parts', label: 'Parts', icon: Package },
      { href: '/dashboard/general-inventory', label: 'General Inventory', icon: Boxes },
      { href: '/dashboard/restock', label: 'Restock', icon: RefreshCw },
    ],
  },
  {
    id: 'repairs',
    label: 'Repairs',
    items: [
      { href: '/dashboard/repairs', label: 'Repair Board', icon: Hammer },
      { href: '/dashboard/jobs', label: 'All Jobs', icon: Wrench, exclude: ['/dashboard/jobs/new'] },
      { href: '/dashboard/repair-customers', label: 'Repair Customers', icon: UserRound },
      { href: '/dashboard/services', label: 'Services', icon: Tags },
    ],
  },
  {
    id: 'business',
    label: 'Business',
    items: [
      { href: '/dashboard/suppliers', label: 'Suppliers', icon: Truck },
      { href: '/dashboard/finance', label: 'Finance', icon: Landmark },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    collapsible: true,
    items: [
      { href: '/dashboard/settings', label: 'General', icon: Settings, exclude: ['/dashboard/settings/categories', '/dashboard/settings/custom-fields', '/dashboard/settings/deleted'] },
      { href: '/dashboard/settings/categories', label: 'Categories', icon: FolderOpen },
      { href: '/dashboard/settings/custom-fields', label: 'Custom Fields', icon: SlidersHorizontal },
      { href: '/dashboard/settings/deleted', label: 'Deleted Items', icon: Trash2 },
      { href: '/dashboard/admin', label: 'Admin Panel', icon: Settings, exclude: ['/dashboard/admin/print-templates'] },
      { href: '/dashboard/admin/print-templates', label: 'Print Templates', icon: Printer },
    ],
  },
  {
    id: 'tools',
    label: 'Developer tools',
    collapsible: true,
    items: [
      { href: '/debug-inventory', label: 'Debug Inventory', icon: Bug },
      { href: '/debug-database-paths', label: 'Database Paths', icon: Database },
    ],
  },
];

/** The app uses trailingSlash, so "/dashboard/" and "/dashboard" are the same page. */
export function normalizePath(pathname: string | null | undefined): string {
  if (!pathname) return '/';
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

export function isNavItemActive(item: NavItem, rawPathname: string): boolean {
  const pathname = normalizePath(rawPathname);
  if (item.exclude?.some((p) => pathname.startsWith(p))) return false;
  if (item.href === '/dashboard') return pathname === '/dashboard';
  if (pathname === item.href || pathname.startsWith(item.href + '/')) return true;
  return item.match?.some((p) => pathname.startsWith(p)) ?? false;
}

/** Title for the header, from the most specific nav item or quick action that matches. */
export function getPageTitle(rawPathname: string): string {
  const pathname = normalizePath(rawPathname);
  const qa = quickActions.find((a) => pathname.startsWith(a.href));
  if (qa) return qa.longLabel;
  let best: NavItem | undefined;
  for (const g of navGroups) {
    for (const item of g.items) {
      if (isNavItemActive(item, pathname) && (!best || item.href.length > best.href.length)) best = item;
    }
  }
  return best?.label ?? 'CellSmart';
}
