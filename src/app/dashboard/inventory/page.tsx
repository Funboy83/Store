import Link from 'next/link';
import { getInventory } from '@/lib/actions/inventory';
import { Button } from '@/components/ui/button';
import { PackagePlus, History, ClipboardList, BookOpen, Search, ScanLine } from 'lucide-react';
import { DataTable } from '@/components/inventory/data-table';
import { columns } from '@/components/inventory/columns';

export const dynamic = 'force-dynamic';

export default async function InventoryPage() {
  const inventory = await getInventory();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>
        <div className="flex flex-wrap items-center gap-2">
          <form action="/dashboard/inventory/lookup" method="get" className="flex items-center gap-2">
            <input
              name="imei"
              placeholder="Look up IMEI / serial"
              className="h-10 w-56 rounded-md border border-input bg-background px-3 text-sm"
              aria-label="Look up IMEI or serial"
            />
            <Button type="submit" variant="outline" size="icon" aria-label="Look up"><Search className="h-4 w-4" /></Button>
          </form>
          <Link href="/dashboard/inventory/history" passHref>
            <Button variant="outline">
              <History className="mr-2 h-4 w-4" />
              History
            </Button>
          </Link>
          <Link href="/dashboard/catalog" passHref>
            <Button variant="outline">
              <BookOpen className="mr-2 h-4 w-4" />
              Catalog
            </Button>
          </Link>
          <Link href="/dashboard/inventory/stock-count" passHref>
            <Button variant="outline">
              <ScanLine className="mr-2 h-4 w-4" />
              Stock count
            </Button>
          </Link>
          <Link href="/dashboard/inventory/receipts" passHref>
            <Button variant="outline">
              <ClipboardList className="mr-2 h-4 w-4" />
              Receipts
            </Button>
          </Link>
          <Link href="/dashboard/inventory/receive" passHref>
            <Button>
              <PackagePlus className="mr-2 h-4 w-4" />
              Receive phones
            </Button>
          </Link>
        </div>
      </div>
      <DataTable columns={columns} data={inventory} />
    </div>
  );
}
