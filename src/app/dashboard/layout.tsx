import { DashboardShell } from '@/components/layout/dashboard-shell';

// Every page here shows live store data. Without this, pages are built once at deploy
// and keep showing the numbers from that moment.
export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
