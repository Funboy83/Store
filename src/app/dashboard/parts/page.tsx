import { Button } from '@/components/ui/button';
import { Plus, Package } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import Link from 'next/link';
import { getParts, getPartsStats } from '@/lib/actions/parts';
import { PartsTable, PartsStatsCards } from '@/components/parts';

export default async function PartsPage() {
  const parts = await getParts();
  const stats = await getPartsStats();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Package}
        title="Parts"
        description={`Repair parts and components (${parts.length} total)`}
        actions={
          <Button asChild>
            <Link href="/dashboard/parts/new">
              <Plus className="h-4 w-4 mr-2" />
              Add Part
            </Link>
          </Button>
        }
      />

      {/* Stats Cards */}
      <PartsStatsCards stats={stats} />

      {/* Parts Table */}
      <PartsTable parts={parts} />
    </div>
  );
}