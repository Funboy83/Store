import { RepairStatsCards } from '@/components/repairs/repair-stats-cards';
import { RecentJobsTable } from '@/components/repairs/recent-jobs-table';
import { PendingPickups } from '@/components/repairs/pending-pickups';
import { InventoryStatsCard } from '@/components/repairs/inventory-stats-card';
import { getRepairJobStats } from '@/lib/actions/repair-jobs';
import { Button } from '@/components/ui/button';
import { Plus, Search, Hammer, DollarSign, CalendarDays, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/layout/page-header';
import Link from 'next/link';

export default async function RepairDashboardPage() {
  const stats = await getRepairJobStats();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Hammer}
        title="Repair Board"
        description="Every device in the shop, from check-in to pickup."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/jobs">
                <Search className="h-4 w-4 mr-2" />
                Find a job
              </Link>
            </Button>
            <Button asChild>
              <Link href="/dashboard/jobs/new">
                <Plus className="h-4 w-4 mr-2" />
                New repair job
              </Link>
            </Button>
          </>
        }
      />

      {/* Stats Cards */}
      <RepairStatsCards stats={stats.jobs} />

      {/* Revenue Cards */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: 'Today', value: stats.revenue.today, icon: DollarSign },
          { label: 'This Week', value: stats.revenue.thisWeek, icon: CalendarDays },
          { label: 'This Month', value: stats.revenue.thisMonth, icon: TrendingUp },
        ].map((r) => (
          <Card key={r.label} className="flex items-center gap-3 p-4 sm:p-5">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-600/10 sm:flex">
              <r.icon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground sm:text-sm">{r.label}</p>
              <p className="text-lg font-bold tabular-nums sm:text-2xl">${r.value}</p>
            </div>
          </Card>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-4">
        {/* Recent Jobs - Takes 2 columns */}
        <div className="lg:col-span-2">
          <RecentJobsTable jobs={stats.recentJobs} />
        </div>

        {/* Sidebar - Takes 2 columns */}
        <div className="lg:col-span-2 space-y-6">
          {/* Pending Pickups */}
          <PendingPickups jobs={stats.pendingPickups} />
          
          {/* Inventory Integration */}
          <InventoryStatsCard />
        </div>
      </div>

      {/* Quick Actions */}
      <Card className="p-5 sm:p-6">
        <h3 className="font-semibold mb-4">Quick Actions</h3>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <Button variant="outline" className="justify-start" asChild>
            <Link href="/dashboard/jobs/new">
              <Plus className="h-4 w-4 mr-2" />
              Create New Job
            </Link>
          </Button>
          <Button variant="outline" className="justify-start" asChild>
            <Link href="/dashboard/jobs?status=in-progress">
              <Search className="h-4 w-4 mr-2" />
              View In Progress
            </Link>
          </Button>
          <Button variant="outline" className="justify-start" asChild>
            <Link href="/dashboard/customers">
              <Search className="h-4 w-4 mr-2" />
              Customer Lookup
            </Link>
          </Button>
          <Button variant="outline" className="justify-start" asChild>
            <Link href="/dashboard/jobs?status=ready-for-pickup">
              <Search className="h-4 w-4 mr-2" />
              Ready for Pickup
            </Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}