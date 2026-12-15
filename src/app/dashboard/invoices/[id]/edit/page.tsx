
import { getInvoiceById } from "@/lib/actions/invoice";
import { getInventory } from "@/lib/actions/inventory";
import { getCustomers } from "@/lib/actions/customers";
import { getCatalog } from "@/lib/actions/catalog";
import { notFound } from 'next/navigation';
import { InvoiceForm } from "@/components/invoices/invoice-form";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [invoice, inventory, customers, catalog] = await Promise.all([
    getInvoiceById(id),
    getInventory(),
    getCustomers(),
    getCatalog(),
  ]);

  if (!invoice) {
    notFound();
  }

  // Prevent editing paid or partial invoices
  if (invoice.status === 'Paid' || invoice.status === 'Partial') {
    notFound();
  }

  return (
    <div className="flex flex-col gap-4 h-full">
       <div className="flex items-center gap-4 print:hidden">
        <Link href={`/dashboard/invoices/${id}`} passHref>
          <Button variant="outline" size="icon">
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only">Back to Invoice</span>
          </Button>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight flex-1">
          Edit Invoice {invoice.invoiceNumber}
        </h1>
      </div>

      <InvoiceForm 
        invoice={invoice} 
        inventory={inventory} 
        customers={customers} 
        catalog={catalog}
      />
    </div>
  );
}
