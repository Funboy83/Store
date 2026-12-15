import { InvoiceForm } from "@/components/invoices/invoice-form";
import { getInventory } from "@/lib/actions/inventory";
import { getCustomers } from "@/lib/actions/customers";
import { getCatalog } from "@/lib/actions/catalog";

export default async function CreateInvoicePage() {
  const [inventory, customers, catalog] = await Promise.all([
    getInventory(),
    getCustomers(),
    getCatalog(),
  ]);

  return (
    <div className="flex flex-col gap-4 h-full">
      <InvoiceForm inventory={inventory} customers={customers} catalog={catalog} />
    </div>
  );
}
