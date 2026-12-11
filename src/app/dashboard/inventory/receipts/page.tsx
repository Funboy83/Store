import Link from 'next/link';
import { ArrowLeft, PackagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getPhoneReceipts } from '@/lib/actions/phone-receipts';

export const dynamic = 'force-dynamic';

const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default async function PhoneReceiptsPage() {
  const receipts = await getPhoneReceipts();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/inventory"><Button variant="outline" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
          <h1 className="text-2xl font-bold tracking-tight">Phone purchase receipts</h1>
        </div>
        <Link href="/dashboard/inventory/receive"><Button><PackagePlus className="mr-2 h-4 w-4" />Receive phones</Button></Link>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Supplier invoice #</TableHead>
              <TableHead className="text-right">Phones</TableHead>
              <TableHead className="text-right">Total cost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receipts.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">No receipts yet.</TableCell></TableRow>
            ) : receipts.map(r => (
              <TableRow key={r.id}>
                <TableCell><Link href={`/dashboard/inventory/receipts/${r.id}`} className="font-medium underline">{r.receiptNumber}</Link></TableCell>
                <TableCell>{r.date}</TableCell>
                <TableCell>{r.supplierName}</TableCell>
                <TableCell>{r.reference || '—'}</TableCell>
                <TableCell className="text-right">{r.totalQuantity}</TableCell>
                <TableCell className="text-right">{money(r.totalCost)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
