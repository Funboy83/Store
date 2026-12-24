import { Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { getCustomers } from '@/lib/actions/customers';
import { CustomerTable } from './customer-table';
import { CustomerStats } from '@/components/customers/stats-cards';

// What customers owe must be current, not a saved copy of the page
export const dynamic = 'force-dynamic';

export default async function CustomersPage() {
  const customers = await getCustomers();

  // Calculate stats
  const totalCustomers = customers.length;
  const activeCustomers = customers.filter(c => c.status === 'active').length;
  const totalDebt = customers.reduce((acc, c) => acc + (c.debt || 0), 0);
  const totalSales = customers.reduce((acc, c) => acc + (c.totalSpent || 0), 0);

  return (
    <div className="flex flex-col gap-6">
        <PageHeader icon={Users} title="Customers" description="Store customers, what they bought and what they owe." />
        <CustomerStats
          totalCustomers={totalCustomers}
          activeCustomers={activeCustomers}
          totalDebt={totalDebt}
          totalSales={totalSales}
        />
        <CustomerTable customers={customers} />
    </div>
  );
}
