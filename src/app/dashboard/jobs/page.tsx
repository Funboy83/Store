import { getRepairJobs } from '@/lib/actions/repair-jobs';
import { JobsWorkspace } from '@/components/repairs/jobs-workspace';

export const dynamic = 'force-dynamic';

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [jobs, { status }] = await Promise.all([getRepairJobs(), searchParams]);
  return <JobsWorkspace initialJobs={jobs} initialStatus={status} />;
}
