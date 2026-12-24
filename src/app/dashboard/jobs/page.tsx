'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Plus, Wrench } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { getRepairJobs } from '@/lib/actions/repair-jobs';
import { JobsTable } from '@/components/repairs/jobs-table';
import { RepairJob } from '@/lib/types';

type JobFilter = 'unpaid' | 'progress' | 'ready' | 'paid';

export default function JobsPage() {
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<JobFilter>('unpaid');

  // Links from the Repair Board open one of the tabs directly
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get('status');
    if (status === 'in-progress') setFilter('progress');
    if (status === 'ready-for-pickup') setFilter('ready');
  }, []);

  useEffect(() => {
    const loadJobs = async () => {
      try {
        const jobsData = await getRepairJobs();
        setJobs(jobsData);
      } catch (error) {
        console.error('Error loading jobs:', error);
      } finally {
        setLoading(false);
      }
    };

    loadJobs();
  }, []);

  // Filter jobs based on selected filter
  const filteredJobs = jobs.filter(job => {
    switch (filter) {
      case 'paid':
        return job.isPaid;
      case 'ready':
        return job.status === 'Ready for Pickup';
      case 'progress':
        return job.status === 'In Progress';
      case 'unpaid':
      default:
        return !job.isPaid;
    }
  });

  const getFilterTitle = () => {
    switch (filter) {
      case 'paid':
        return 'Paid Jobs';
      case 'ready':
        return 'Ready for Pickup';
      case 'progress':
        return 'In Progress';
      case 'unpaid':
      default:
        return 'Unpaid Jobs';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-2 text-muted-foreground">Loading jobs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Wrench}
        title={getFilterTitle()}
        description={`${filteredJobs.length} of ${jobs.length} total jobs`}
        actions={
          <Button asChild>
            <Link href="/dashboard/jobs/new">
              <Plus className="h-4 w-4 mr-2" />
              New repair job
            </Link>
          </Button>
        }
      />

      {/* Filter tabs */}
      <div className="inline-flex w-fit max-w-full overflow-x-auto rounded-xl border bg-muted/60 p-1">
        {([
          ['unpaid', 'Unpaid'],
          ['progress', 'In Progress'],
          ['ready', 'Ready for Pickup'],
          ['paid', 'Paid'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
              filter === key ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <JobsTable jobs={filteredJobs} />
    </div>
  );
}