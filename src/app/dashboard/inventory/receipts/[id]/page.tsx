import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getPhoneReceipt } from '@/lib/actions/phone-receipts';

export const dynamic = 'force-dynamic';

const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default async function PhoneReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const receipt = await getPhoneReceipt(id);
  if (!receipt) notFound();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Link href="/dashboard/inventory/receipts"><Button variant="outline" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Receipt {receipt.receiptNumber}</h1>
          <p className="text-sm text-muted-foreground">
            {receipt.date} · {receipt.supplierName}{receipt.reference ? ` · Supplier invoice ${receipt.reference}` : ''}
          </p>
        </div>
      </div>
      <div className="flex gap-6 text-sm">
        <div>Phones: <span className="font-semibold">{receipt.totalQuantity}</span></div>
        <div>Total cost: <span className="font-semibold">{money(receipt.totalCost)}</span></div>
      </div>
      {receipt.lines.map((line, i) => (
        <Card key={i}>
          <CardHeader>
            <CardTitle className="text-base">{line.productName}</CardTitle>
            <CardDescription>
              {line.imeis.length} × {money(line.unitCost)} cost · sale price {money(line.price)}
              {line.grade ? ` · Grade ${line.grade}` : ''}{line.condition ? ` · ${line.condition}` : ''} · Battery {line.battery}%
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {line.imeis.map(imei => (
              <Link key={imei} href={`/dashboard/inventory/lookup?imei=${encodeURIComponent(imei)}`}>
                <Badge variant="secondary" className="font-mono hover:underline">{imei}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
      ))}
      {receipt.notes && <p className="text-sm text-muted-foreground">Notes: {receipt.notes}</p>}
    </div>
  );
}
