import Link from 'next/link';
import { ArrowLeft, Search, ScanSearch } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { lookupImei, type ImeiEvent } from '@/lib/actions/imei-lookup';
import { warrantyState, daysLeft } from '@/lib/warranty-utils';

export const dynamic = 'force-dynamic';

const money = (n?: number) =>
  n === undefined || n === null || isNaN(Number(n)) ? '' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n));

const kindVariant: Record<ImeiEvent['kind'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
  Received: 'outline',
  Sold: 'default',
  Returned: 'secondary',
  Voided: 'destructive',
  Deleted: 'destructive',
  Repair: 'secondary',
};

export default async function ImeiLookupPage({ searchParams }: { searchParams: Promise<{ imei?: string }> }) {
  const { imei: query = '' } = await searchParams;
  const result = query ? await lookupImei(query) : null;
  const current = result?.units.find(u => u.status === 'Available') || result?.units[0];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={ScanSearch}
        title="IMEI Lookup"
        description="Scan or type an IMEI or serial to see its full history: received, sold, returned, repaired."
        actions={<Button asChild variant="outline"><Link href="/dashboard/inventory"><ArrowLeft className="mr-2 h-4 w-4" />Phones in stock</Link></Button>}
      />

      <form method="get" className="flex max-w-2xl gap-2">
        <Input className="h-12 rounded-xl text-base font-mono" name="imei" defaultValue={query} placeholder="Scan or type an IMEI or serial" autoFocus />
        <Button type="submit" size="lg"><Search className="mr-2 h-4 w-4" />Look up</Button>
      </form>

      {query && result && result.units.length === 0 && result.events.length === 0 && (
        <p className="text-muted-foreground">Nothing found for {result.imei}.</p>
      )}

      {current && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {[current.brand, current.model, current.storage, current.color].filter(Boolean).join(' ')}
              <Badge className={current.status === 'Available' ? 'bg-green-600' : ''} variant={current.status === 'Available' ? 'default' : 'secondary'}>
                {current.status === 'Available' ? 'In stock' : current.status}
              </Badge>
            </CardTitle>
            <CardDescription className="font-mono">{current.imei}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
            <div>Sale price: <span className="font-medium">{money(current.price) || '—'}</span></div>
            <div>Cost: <span className="font-medium">{money(current.cost) || '—'}</span></div>
            <div>Supplier: <span className="font-medium">{current.supplierName || '—'}</span>
              {current.receiptId && <> (<Link className="underline" href={`/dashboard/inventory/receipts/${current.receiptId}`}>{current.receiptNumber || 'receipt'}</Link>)</>}
            </div>
            <div>Grade: <span className="font-medium">{current.grade || '—'}</span></div>
            <div>Condition: <span className="font-medium">{current.condition || '—'}</span></div>
            <div>Battery: <span className="font-medium">{current.battery ?? '—'}%</span></div>
            {result!.units.length > 1 && (
              <div className="sm:col-span-3 text-muted-foreground">This IMEI has come into stock {result!.units.length} times (bought back or traded in).</div>
            )}
          </CardContent>
        </Card>
      )}

      {result && result.warranties.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Warranty</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {result.warranties.map(w => {
              const state = warrantyState(w);
              return (
                <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0">
                  <div>
                    <Badge variant={state === 'Active' ? 'default' : state === 'Void' ? 'destructive' : 'secondary'}>{state}</Badge>{' '}
                    {w.months} months, {w.startDate} to {w.endDate}
                    {(state === 'Active' || state === 'Expiring soon') && <span className="text-muted-foreground"> ({daysLeft(w.endDate)} days left)</span>}
                    {w.voidReason && <span className="text-muted-foreground"> · {w.voidReason}</span>}
                  </div>
                  <div className="text-muted-foreground">
                    {w.customerName}{w.customerPhone ? ` · ${w.customerPhone}` : ''}
                    {w.invoiceId && <> · <Link className="underline" href={`/dashboard/invoices/${w.invoiceId}`}>{w.invoiceNumber || 'invoice'}</Link></>}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {result && result.events.length > 0 && (
        <Card>
          <CardHeader><CardTitle>History</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {result.events.map((e, i) => (
                <li key={i} className="flex flex-wrap items-start justify-between gap-2 border-b pb-3 last:border-0">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={kindVariant[e.kind]}>{e.kind}</Badge>
                      {e.href ? <Link href={e.href} className="font-medium underline">{e.title}</Link> : <span className="font-medium">{e.title}</span>}
                    </div>
                    {e.detail && <div className="text-sm text-muted-foreground">{e.detail}</div>}
                  </div>
                  <div className="text-right text-sm">
                    <div>{e.at ? new Date(e.at).toLocaleString() : ''}</div>
                    <div className="text-muted-foreground">{money(e.amount)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
