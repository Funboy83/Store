

import { getCustomerDetails } from '@/lib/actions/customers';
import { notFound } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Mail, MapPin, Phone, CreditCard } from 'lucide-react';
import Link from 'next/link';
import { InvoiceTable } from '@/components/invoices/invoice-table';
import { EditCustomerButton, SendReminderButton } from '@/components/customers/customer-actions';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { isWalkIn } from '@/lib/walk-in';

export default async function CustomerDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getCustomerDetails(id);

  if (!data) {
    notFound();
  }

  const { customer, invoices } = data;
  const isWalkInCustomer = isWalkIn(customer.id);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/dashboard/customers" passHref>
          <Button variant="outline" size="icon">
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only">Back to Customers</span>
          </Button>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Customer Details</h1>
        {!isWalkInCustomer && (
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <SendReminderButton customer={customer} />
            <Link href={`/dashboard/customers/${customer.id}/payment`} passHref>
              <Button variant="outline">
                <CreditCard className="mr-2 h-4 w-4" />
                Payment
              </Button>
            </Link>
            <EditCustomerButton customer={customer} />
          </div>
        )}
      </div>
      
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start gap-4 space-y-0 pb-4">
          <Avatar className="w-16 h-16 text-2xl">
            <AvatarFallback>{customer.name.charAt(0)}</AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <CardTitle className="text-3xl">{customer.name}</CardTitle>
              <Badge className={cn('text-base', customer.status === 'active' ? 'bg-green-600' : 'bg-gray-500')}>{customer.status}</Badge>
            </div>
            <div className="mt-1 text-sm text-muted-foreground">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {customer.email && <a href={`mailto:${customer.email}`} className="flex items-center gap-1.5"><Mail className="h-4 w-4" /> {customer.email}</a>}
                {customer.phone && <a href={`tel:${customer.phone}`} className="flex items-center gap-1.5"><Phone className="h-4 w-4" /> {customer.phone}</a>}
                {customer.address && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" /> {customer.address}</span>}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-right">
              <div>
                <p className="text-sm text-muted-foreground">Total Spent</p>
                <p className="text-2xl font-bold">
                  {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(customer.totalSpent)}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Invoices</p>
                <p className="text-2xl font-bold">{customer.totalInvoices}</p>
              </div>
               {!isWalkInCustomer && (
                <div className="col-span-2">
                  <p className="text-sm text-muted-foreground">Outstanding Debt</p>
                  <p className="text-2xl font-bold text-destructive">
                    {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(customer.debt)}
                  </p>
                </div>
              )}
          </div>
        </CardHeader>
        {customer.notes && (
          <CardContent className="pt-4">
             <Separator className="mb-4" />
            <h3 className="font-semibold text-sm mb-1">Notes</h3>
            <p className="text-sm text-muted-foreground bg-secondary/50 p-3 rounded-md">{customer.notes}</p>
          </CardContent>
        )}
      </Card>
      
      <InvoiceTable invoices={invoices} title={`Invoices for ${customer.name}`} hideRepairInvoices={true} />
    </div>
  );
}
