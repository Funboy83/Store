import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { getWarranties } from '@/lib/actions/warranties';
import { WarrantyTable } from '@/components/warranties/warranty-table';
import { warrantyState } from '@/lib/warranty-utils';

export const dynamic = 'force-dynamic';

export default async function WarrantiesPage() {
  const warranties = await getWarranties();
  const expiringSoon = warranties.filter(w => warrantyState(w) === 'Expiring soon').length;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={ShieldCheck}
        title="Warranties"
        description={<>
          A warranty is created for every phone sold whose catalog product has warranty months.
          {expiringSoon > 0 && ` ${expiringSoon} expiring in the next 30 days.`}
        </>}
      />
      <WarrantyTable warranties={warranties} />
    </div>
  );
}
