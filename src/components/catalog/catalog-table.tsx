'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { setCatalogProductActive } from '@/lib/actions/catalog';
import type { CatalogProduct } from '@/lib/types';
import { findCatalogByCode } from '@/lib/catalog-utils';

const money = (n?: number) =>
  n === undefined || n === null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export function CatalogTable({ products }: { products: CatalogProduct[] }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [isPending, startTransition] = useTransition();

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    // A scanned UPC or part number shows that one product, hidden or not.
    const scanned = q ? findCatalogByCode(products, search) : undefined;
    if (scanned) return [scanned];
    return products.filter(p =>
      (showHidden || p.active) &&
      (!q || [p.brand, p.model, p.storage, p.color, p.carrier, p.upc, p.partNumber].join(' ').toLowerCase().includes(q))
    );
  }, [products, search, showHidden]);

  const toggleActive = (p: CatalogProduct) => {
    startTransition(async () => {
      const result = await setCatalogProductActive(p.id, !p.active);
      if (!result.success) toast({ title: 'Error', description: result.error, variant: 'destructive' });
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <Input placeholder="Search or scan UPC, part number, model..." value={search} onChange={e => setSearch(e.target.value)} className="max-w-sm" />
        <div className="flex items-center gap-2">
          <Switch id="show-hidden" checked={showHidden} onCheckedChange={setShowHidden} />
          <Label htmlFor="show-hidden">Show hidden products</Label>
        </div>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Storage</TableHead>
              <TableHead>Color</TableHead>
              <TableHead>Carrier</TableHead>
              <TableHead className="text-right">Sale price</TableHead>
              <TableHead className="text-right">Usual cost</TableHead>
              <TableHead className="text-right">Warranty</TableHead>
              <TableHead className="text-right">In stock</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="h-24 text-center text-muted-foreground">
                  {products.length === 0 ? 'No products yet. Add your first phone model to the catalog.' : 'No products match.'}
                </TableCell>
              </TableRow>
            ) : rows.map(p => (
              <TableRow key={p.id} className={p.active ? '' : 'opacity-60'}>
                <TableCell>
                  <div className="font-medium">{p.model}</div>
                  <div className="text-sm text-muted-foreground">{p.brand}</div>
                  {(p.partNumber || p.upc) && (
                    <div className="font-mono text-xs text-muted-foreground">
                      {[p.partNumber, p.upc && `UPC ${p.upc}`].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </TableCell>
                <TableCell>{p.storage}</TableCell>
                <TableCell>{p.color}</TableCell>
                <TableCell>{p.carrier || '—'}</TableCell>
                <TableCell className="text-right">{money(p.price)}</TableCell>
                <TableCell className="text-right">{money(p.cost)}</TableCell>
                <TableCell className="text-right">{p.warrantyMonths ? `${p.warrantyMonths} mo` : '—'}</TableCell>
                <TableCell className="text-right">
                  <Badge variant={p.inStock ? 'default' : 'secondary'}>{p.inStock || 0}</Badge>
                </TableCell>
                <TableCell className="text-right space-x-2 whitespace-nowrap">
                  <Link href={`/dashboard/catalog/${p.id}/edit`}><Button variant="outline" size="sm">Edit</Button></Link>
                  <Button variant="ghost" size="sm" disabled={isPending} onClick={() => toggleActive(p)}>
                    {p.active ? 'Hide' : 'Show'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
