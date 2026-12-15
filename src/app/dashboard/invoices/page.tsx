

'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PlusCircle, ListFilter, ReceiptText } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { getInvoices, archiveInvoice } from '@/lib/actions/invoice';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { InvoiceDetail } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { InvoiceTable } from '@/components/invoices/invoice-table';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

type FilterStatus = 'all' | 'paid' | 'unpaid';

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<InvoiceDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDetail | null>(null);
  const { toast } = useToast();
  const [filter, setFilter] = useState<FilterStatus>('all');

  const fetchAndSetInvoices = async () => {
    setLoading(true);
    try {
      const fetchedInvoices = await getInvoices();
      setInvoices(fetchedInvoices);
    } catch (error) {
      console.error('Error fetching invoices:', error);
      toast({
        title: 'Error',
        description: 'Failed to load invoices. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAndSetInvoices();
  }, []);

  const handleArchiveRequest = (invoice: InvoiceDetail) => {
    setSelectedInvoice(invoice);
    setDialogOpen(true);
  };

  const handleConfirmArchive = async () => {
    if (!selectedInvoice) return;

    const result = await archiveInvoice(selectedInvoice);

    if (result.success) {
      toast({
        title: 'Invoice Voided',
        description: `Invoice ${selectedInvoice.invoiceNumber} has been voided and inventory was restocked.`,
      });
      // Refetch invoices to update the list
      await fetchAndSetInvoices();
    } else {
      toast({
        title: 'Error',
        description: result.error,
        variant: 'destructive',
      });
    }
    setDialogOpen(false);
    setSelectedInvoice(null);
  };

  const filteredInvoices = useMemo(() => {
    if (filter === 'paid') {
      return invoices.filter(inv => inv.status === 'Paid');
    }
    if (filter === 'unpaid') {
      return invoices.filter(inv => inv.status === 'Unpaid' || inv.status === 'Partial');
    }
    return invoices;
  }, [invoices, filter]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ReceiptText}
        title="Invoices"
        description="Every sale, with payment status at a glance."
        actions={
          <Button asChild>
            <Link href="/dashboard/invoices/create">
              <PlusCircle className="mr-2 h-4 w-4" />
              New sale
            </Link>
          </Button>
        }
      />

      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-xl border bg-muted/60 p-1">
          {([
            ['all', 'All', invoices.length],
            ['paid', 'Paid', invoices.filter(inv => inv.status === 'Paid').length],
            ['unpaid', 'Unpaid & Partial', invoices.filter(inv => inv.status === 'Unpaid' || inv.status === 'Partial').length],
          ] as const).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
                filter === key ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {label}
              {!loading && (
                <span className={cn('rounded-full px-1.5 text-xs tabular-nums', filter === key ? 'bg-accent text-accent-foreground' : 'bg-muted-foreground/10')}>
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          className="ml-auto"
          onClick={() => toast({ title: 'Coming Soon!', description: 'Advanced filtering will be available in a future update.'})}
        >
          <ListFilter className="mr-2 h-4 w-4" />
          Filters
        </Button>
      </div>


      {loading ? (
        <Card>
          <CardHeader><Skeleton className="h-6 w-48" /></CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <InvoiceTable invoices={filteredInvoices} onArchive={handleArchiveRequest} hideRepairInvoices={true} />
      )}
      
      <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure you want to void this invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the invoice as 'Voided'. This action will also restock the sold items back into active inventory and reverse any customer debt associated with this invoice. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmArchive}>
              Yes, Void Invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
