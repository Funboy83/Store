import Link from 'next/link';
import { getInventory } from '@/lib/actions/inventory';
import { Button } from '@/components/ui/button';
import { PackagePlus, History, ClipboardList, BookOpen, ScanLine, Smartphone } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/inventory/data-table';
import { columns } from '@/components/inventory/columns';

export const dynamic = 'force-dynamic';

export default async function InventoryPage() {
  const inventory = await getInventory();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={Smartphone}
        title="Phones in Stock"
        description="Every phone, tracked by IMEI or serial."
        actions={
          <>
            <Button asChild variant="outline"><Link href="/dashboard/inventory/history"><History className="mr-2 h-4 w-4" />History</Link></Button>
            <Button asChild variant="outline"><Link href="/dashboard/catalog"><BookOpen className="mr-2 h-4 w-4" />Catalog</Link></Button>
            <Button asChild variant="outline"><Link href="/dashboard/inventory/stock-count"><ScanLine className="mr-2 h-4 w-4" />Stock count</Link></Button>
            <Button asChild variant="outline"><Link href="/dashboard/inventory/receipts"><ClipboardList className="mr-2 h-4 w-4" />Receipts</Link></Button>
            <Button asChild><Link href="/dashboard/inventory/receive"><PackagePlus className="mr-2 h-4 w-4" />Add phones</Link></Button>
          </>
        }
      />
      <DataTable columns={columns} data={inventory} />
    </div>
  );
}
