import { StatsCards } from '@/components/dashboard/stats-cards';
import { SalesChart } from '@/components/dashboard/sales-chart';
import { RecentSales } from '@/components/dashboard/recent-sales';
import { Greeting } from '@/components/dashboard/greeting';
import { QuickActions } from '@/components/dashboard/quick-actions';
import { AdminPanel } from '@/components/admin/admin-panel';
import { AuthDebugPanel } from '@/components/debug/auth-debug';
import { getDashboardStats, getRecentSales, getSalesChartData } from '@/lib/actions/dashboard';

export default async function DashboardPage() {
  const [stats, recentSales, salesChartData] = await Promise.all([
    getDashboardStats(),
    getRecentSales(5),
    getSalesChartData()
  ]);

  return (
    <div className="flex flex-col gap-6">
        <Greeting />
        <QuickActions />
        <StatsCards stats={stats} />
        <div className="grid gap-4 lg:grid-cols-7">
            <div className="lg:col-span-4">
                <SalesChart data={salesChartData} />
            </div>
            <div className="lg:col-span-3">
                <RecentSales sales={recentSales} totalSalesCount={stats.totalSales} />
            </div>
        </div>
        <AdminPanel />
        {process.env.NODE_ENV !== 'production' && <AuthDebugPanel />}
    </div>
  );
}
