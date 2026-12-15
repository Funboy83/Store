import { Landmark } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { getPayments } from '@/lib/actions/payment';
import { RecentPaymentsTable } from '@/components/finance/recent-payments-table';

export default async function FinancePage() {
  const payments = await getPayments();

  // Ensure all data is properly serialized by converting to JSON and back
  const serializedPayments = JSON.parse(JSON.stringify(payments));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon={Landmark} title="Finance" description="Payments received across all invoices." />
      <RecentPaymentsTable payments={serializedPayments} />
    </div>
  );
}
