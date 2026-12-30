import Link from 'next/link';
import { getDeletedRecords } from '@/lib/actions/deleted-records';
import { DeletedRecordsTable } from '@/components/shared/deleted-records-table';

export const dynamic = 'force-dynamic';

export default async function DeletedItemsPage() {
  const records = await getDeletedRecords();
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Deleted Items</h3>
        <p className="text-sm text-muted-foreground">
          Nothing you delete is lost. Restore it here. Deleted phones are in{' '}
          <Link className="underline" href="/dashboard/inventory">Phones in Stock</Link> under Deleted, and deleted models are in the{' '}
          <Link className="underline" href="/dashboard/catalog">Phone Catalog</Link> with Show deleted.
        </p>
      </div>
      <DeletedRecordsTable records={records} />
    </div>
  );
}
