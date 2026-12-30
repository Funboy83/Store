'use client';

import { confirmChange } from '@/components/shared/confirm-change';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { setCatalogProductActive, setCatalogProductDeleted } from '@/lib/actions/catalog';
import type { CatalogProduct } from '@/lib/types';
import { catalogDisplayName, findCatalogByCode } from '@/lib/catalog-utils';

const money = (n?: number) =>
  n === undefined || n === null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export function CatalogTable({ products }: { products: CatalogProduct[] }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [deleting, setDeleting] = useState<CatalogProduct | null>(null);
  const [isPending, startTransition] = useTransition();

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    // A scanned UPC or part number shows that one product, hidden or not.
    const scanned = q ? findCatalogByCode(products, search) : undefined;
    if (scanned) return [scanned];
    return products.filter(p =>
      (showDeleted ? p.deleted : !p.deleted && (showHidden || p.active)) &&
      (!q || [p.brand, p.model, p.storage, p.color, p.carrier, p.upc, p.partNumber].join(' ').toLowerCase().includes(q))
    );
  }, [products, search, showHidden, showDeleted]);
  const deletedCount = products.filter(p => p.deleted).length;

  const toggleActive = async (p: CatalogProduct) => {
    if (p.active && !(await confirmChange({
      title: `Hide ${catalogDisplayName(p)}?`,
      description: 'You can no longer pick it when adding phones. Its phones stay in stock. You can show it again any time.',
      action: 'Hide',
    }))) return;
    startTransition(async () => {
      const result = await setCatalogProductActive(p.id, !p.active);
      if (!result.success) toast({ title: 'Error', description: result.error, variant: 'destructive' });
    });
  };

  const setDeleted = (p: CatalogProduct, deleted: boolean) => {
    startTransition(async () => {
      const result = await setCatalogProductDeleted(p.id, deleted);
      toast(result.success
        ? {
            title: deleted ? 'Model deleted' : 'Model restored',
            description: deleted ? 'You can restore it: turn on Show deleted.' : `${p.model} is back in the catalog.`,
          }
        : { title: 'Error', description: result.error, variant: 'destructive' });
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
        <div className="flex items-center gap-2">
          <Switch id="show-deleted" checked={showDeleted} onCheckedChange={setShowDeleted} />
          <Label htmlFor="show-deleted">Show deleted ({deletedCount})</Label>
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
                  {p.deleted ? (
                    <Button variant="outline" size="sm" disabled={isPending} onClick={() => setDeleted(p, false)}>Restore</Button>
                  ) : (
                    <>
                      <Link href={`/dashboard/catalog/${p.id}/edit`}><Button variant="outline" size="sm">Edit</Button></Link>
                      <Button variant="ghost" size="sm" disabled={isPending} onClick={() => toggleActive(p)}>
                        {p.active ? 'Hide' : 'Show'}
                      </Button>
                      <Button variant="ghost" size="sm" className="text-destructive" disabled={isPending} onClick={() => setDeleting(p)}>
                        Delete
                      </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <AlertDialog open={!!deleting} onOpenChange={open => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting && catalogDisplayName(deleting)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.inStock
                ? `Its ${deleting.inStock} ${deleting.inStock === 1 ? 'phone stays' : 'phones stay'} in stock and can still be sold. `
                : ''}
              You can restore the model any time with Show deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && setDeleted(deleting, true)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
