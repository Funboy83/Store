import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { JobDetailView } from '@/components/repairs/job-detail-view';
import { getRepairJobById } from '@/lib/actions/repair-jobs';

interface JobDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; pay?: string }>;
}

export default async function JobDetailPage({ params, searchParams }: JobDetailPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const job = await getRepairJobById(id);
  if (!job) notFound();

  return (
    <div className="space-y-3">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/dashboard/jobs"><ArrowLeft className="mr-2 h-4 w-4" />Repair jobs</Link>
      </Button>
      <JobDetailView job={job} justCreated={query.new === '1'} openPayment={query.pay === '1'} />
    </div>
  );
}
