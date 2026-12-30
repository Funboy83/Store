'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { restoreDeletedRecord, type DeletedRecord } from '@/lib/actions/deleted-records';

export function DeletedRecordsTable({ records }: { records: DeletedRecord[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const restore = (record: DeletedRecord) =>
    startTransition(async () => {
      const result = await restoreDeletedRecord(record.id);
      toast(result.success
        ? { title: 'Restored', description: record.name }
        : { title: 'Not restored', description: result.error, variant: 'destructive' });
      router.refresh();
    });

  return (
    <div className="rounded-md border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="hidden sm:table-cell">Deleted</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">Nothing deleted.</TableCell>
            </TableRow>
          ) : records.map(r => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{r.name}</TableCell>
              <TableCell>{r.kind}</TableCell>
              <TableCell className="hidden sm:table-cell" suppressHydrationWarning>
                {r.deletedAt ? new Date(r.deletedAt).toLocaleString('en-US') : ''}
              </TableCell>
              <TableCell className="text-right">
                <Button variant="outline" size="sm" disabled={isPending} onClick={() => restore(r)}>Restore</Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
