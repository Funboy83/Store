import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ReceiveForm } from '@/components/receipts/receive-form';
import { getCatalog } from '@/lib/actions/catalog';
import { getSuppliers } from '@/lib/actions/suppliers';

export const dynamic = 'force-dynamic';

export default async function ReceivePhonesPage() {
  const [allModels, suppliers] = await Promise.all([getCatalog(), getSuppliers()]);
  const catalog = allModels.filter(p => !p.deleted);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Link href="/dashboard/inventory"><Button variant="outline" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Receive phones</h1>
          <p className="text-sm text-muted-foreground">Pick catalog products and scan each phone&apos;s IMEI or serial. Each one becomes a stock unit.</p>
        </div>
      </div>
      {catalog.length === 0 && (
        <p className="text-muted-foreground">
          Your catalog is empty. Scan a box UPC below to add its phone model, or <Link href="/dashboard/catalog/new" className="underline">add a phone model</Link>.
        </p>
      )}
      <ReceiveForm catalog={catalog} suppliers={suppliers.filter(s => s.status !== 'inactive')} />
    </div>
  );
}
