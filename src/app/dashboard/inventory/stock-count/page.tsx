import Link from 'next/link';
import { ArrowLeft, ScanLine } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getInventory } from '@/lib/actions/inventory';
import { getStockCounts } from '@/lib/actions/stock-counts';
import { StockCountWorkspace } from '@/components/stock-count/stock-count-workspace';

export const dynamic = 'force-dynamic';

export default async function StockCountPage() {
  const [inventory, counts] = await Promise.all([getInventory(), getStockCounts()]);
  const inStock = inventory.filter(p => p.status === 'Available');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={ScanLine}
        title="Stock Count"
        description="Scan every phone on the shelf. We show what is missing and what is extra."
        actions={<Button asChild variant="outline"><Link href="/dashboard/inventory"><ArrowLeft className="mr-2 h-4 w-4" />Phones in stock</Link></Button>}
      />
      <StockCountWorkspace inStock={inStock} />
      {counts.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Past counts</h2>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead className="text-right">Expected</TableHead>
                  <TableHead className="text-right">Matched</TableHead>
                  <TableHead className="text-right">Missing</TableHead>
                  <TableHead className="text-right">Extra</TableHead>
                  <TableHead>Missing IMEIs</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {counts.slice(0, 20).map(c => (
                  <TableRow key={c.id}>
                    <TableCell>{c.createdAt ? new Date(c.createdAt).toLocaleString() : ''}</TableCell>
                    <TableCell>{c.scope}</TableCell>
                    <TableCell className="text-right">{c.expected}</TableCell>
                    <TableCell className="text-right">{c.matched.length}</TableCell>
                    <TableCell className="text-right">{c.missing.length}</TableCell>
                    <TableCell className="text-right">{c.extra.length}</TableCell>
                    <TableCell className="max-w-xs truncate font-mono text-xs" title={c.missing.join(', ')}>{c.missing.join(', ') || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
