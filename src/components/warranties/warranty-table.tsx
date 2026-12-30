'use client';

import { confirmChange } from '@/components/shared/confirm-change';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { updateWarrantyMonths } from '@/lib/actions/warranties';
import { warrantyState, daysLeft, type WarrantyState } from '@/lib/warranty-utils';
import type { Warranty } from '@/lib/types';

const stateVariant: Record<WarrantyState, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  Active: 'default',
  'Expiring soon': 'outline',
  Expired: 'secondary',
  Void: 'destructive',
};

export function WarrantyTable({ warranties }: { warranties: Warranty[] }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | WarrantyState>('all');
  const [editing, setEditing] = useState<{ id: string; months: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return warranties
      .map(w => ({ ...w, state: warrantyState(w) }))
      .filter(w => filter === 'all' || w.state === filter)
      .filter(w => !q || [w.imei, w.productName, w.customerName, w.customerPhone, w.invoiceNumber].join(' ').toLowerCase().includes(q));
  }, [warranties, search, filter]);

  const saveMonths = async (w: Warranty) => {
    const months = parseInt(editing?.months || '', 10);
    if (!(await confirmChange({
      title: 'Change this warranty?',
      description: `${w.productName} (${w.imei}) goes from ${w.months} to ${months || 0} months.`,
      action: 'Change warranty',
    }))) return;
    startTransition(async () => {
      const result = await updateWarrantyMonths(w.id, w.startDate, months);
      if (result.success) {
        setEditing(null);
        toast({ title: 'Warranty updated' });
      } else {
        toast({ title: 'Error', description: result.error, variant: 'destructive' });
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <Input placeholder="Search IMEI, customer, phone number, invoice..." value={search} onChange={e => setSearch(e.target.value)} className="max-w-sm" />
        <Select value={filter} onValueChange={v => setFilter(v as typeof filter)}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All warranties</SelectItem>
            <SelectItem value="Active">Active</SelectItem>
            <SelectItem value="Expiring soon">Expiring soon (30 days)</SelectItem>
            <SelectItem value="Expired">Expired</SelectItem>
            <SelectItem value="Void">Void</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>IMEI / serial</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Start</TableHead>
              <TableHead>End</TableHead>
              <TableHead>Months</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow><TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                {warranties.length === 0 ? 'No warranties yet. Set warranty months on catalog products and they are created when a phone is sold.' : 'No warranties match.'}
              </TableCell></TableRow>
            ) : rows.map(w => (
              <TableRow key={w.id}>
                <TableCell><Link className="font-mono underline" href={`/dashboard/inventory/lookup?imei=${encodeURIComponent(w.imei)}`}>{w.imei}</Link></TableCell>
                <TableCell>{w.productName}</TableCell>
                <TableCell>
                  <div>{w.customerName}</div>
                  {w.customerPhone && <div className="text-xs text-muted-foreground">{w.customerPhone}</div>}
                </TableCell>
                <TableCell>{w.invoiceId ? <Link className="underline" href={`/dashboard/invoices/${w.invoiceId}`}>{w.invoiceNumber || 'View'}</Link> : '—'}</TableCell>
                <TableCell>{w.startDate}</TableCell>
                <TableCell>
                  {w.endDate}
                  {w.state !== 'Void' && w.state !== 'Expired' && <div className="text-xs text-muted-foreground">{daysLeft(w.endDate)} days left</div>}
                </TableCell>
                <TableCell>
                  {editing?.id === w.id ? (
                    <div className="flex items-center gap-1">
                      <Input className="h-8 w-16" type="number" min="0" max="120" value={editing.months} onChange={e => setEditing({ id: w.id, months: e.target.value })} />
                      <Button size="sm" disabled={isPending} onClick={() => saveMonths(w)}>Save</Button>
                    </div>
                  ) : (
                    <button type="button" className="underline decoration-dotted" disabled={w.status === 'void'} onClick={() => setEditing({ id: w.id, months: String(w.months) })}>
                      {w.months}
                    </button>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={stateVariant[w.state]}>{w.state}</Badge>
                  {w.voidReason && <div className="text-xs text-muted-foreground">{w.voidReason}</div>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
