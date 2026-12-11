import { getWarranties } from '@/lib/actions/warranties';
import { WarrantyTable } from '@/components/warranties/warranty-table';
import { warrantyState } from '@/lib/warranty-utils';

export const dynamic = 'force-dynamic';

export default async function WarrantiesPage() {
  const warranties = await getWarranties();
  const expiringSoon = warranties.filter(w => warrantyState(w) === 'Expiring soon').length;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Warranties</h1>
        <p className="text-sm text-muted-foreground">
          A warranty is created for every phone sold whose catalog product has warranty months.
          {expiringSoon > 0 && ` ${expiringSoon} expiring in the next 30 days.`}
        </p>
      </div>
      <WarrantyTable warranties={warranties} />
    </div>
  );
}
