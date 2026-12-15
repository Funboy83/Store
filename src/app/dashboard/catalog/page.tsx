import Link from 'next/link';
import { PlusCircle, PackagePlus, FolderOpen } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { getCatalog } from '@/lib/actions/catalog';
import { CatalogTable } from '@/components/catalog/catalog-table';

export const dynamic = 'force-dynamic';

export default async function CatalogPage() {
  const products = await getCatalog();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={FolderOpen}
        title="Phone Catalog"
        description="Phone models you sell. Stock is added per IMEI on purchase receipts."
        actions={
          <>
            <Button asChild variant="outline"><Link href="/dashboard/inventory/receive"><PackagePlus className="mr-2 h-4 w-4" />Add phones</Link></Button>
            <Button asChild><Link href="/dashboard/catalog/new"><PlusCircle className="mr-2 h-4 w-4" />Add model</Link></Button>
          </>
        }
      />
      <CatalogTable products={products} />
    </div>
  );
}
