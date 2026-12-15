import Link from 'next/link';
import { PlusCircle, PackagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getCatalog } from '@/lib/actions/catalog';
import { CatalogTable } from '@/components/catalog/catalog-table';

export const dynamic = 'force-dynamic';

export default async function CatalogPage() {
  const products = await getCatalog();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Phone Catalog</h1>
          <p className="text-sm text-muted-foreground">Phone models you sell. Stock is added per IMEI on purchase receipts.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/inventory/receive">
            <Button variant="outline"><PackagePlus className="mr-2 h-4 w-4" />Receive phones</Button>
          </Link>
          <Link href="/dashboard/catalog/new">
            <Button><PlusCircle className="mr-2 h-4 w-4" />Add product</Button>
          </Link>
        </div>
      </div>
      <CatalogTable products={products} />
    </div>
  );
}
