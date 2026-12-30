'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Search, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { cn } from '@/lib/utils';
import { isOpenJob } from '@/lib/repair-totals';
import { matchScore } from '@/lib/search-utils';
import type { RepairJob } from '@/lib/types';
import { JobsTable } from './jobs-table';
import { deviceName } from './job-status';

const TABS = [
  { key: 'open', label: 'Open', test: isOpenJob },
  { key: 'in-progress', label: 'In progress', test: (j: RepairJob) => isOpenJob(j) && j.status === 'In Progress' },
  { key: 'waiting', label: 'Waiting for parts', test: (j: RepairJob) => isOpenJob(j) && j.status === 'Waiting for Parts' },
  { key: 'ready-for-pickup', label: 'Ready', test: (j: RepairJob) => isOpenJob(j) && j.status === 'Ready for Pickup' },
  { key: 'paid', label: 'Paid', test: (j: RepairJob) => j.isPaid },
  { key: 'cancelled', label: 'Cancelled', test: (j: RepairJob) => j.status === 'Cancelled' },
] as const;

/** Job number first, then name, phone, model, IMEI and problem. */
function searchScore(query: string, job: RepairJob): number {
  if (query.trim().replace(/^#/, '') === job.jobId) return 200;
  return matchScore(query, {
    name: job.customerName,
    phone: job.customerPhone,
    extra: [job.jobId, deviceName(job), job.imei, job.serialNumber, job.problemDescription],
  });
}

export function JobsWorkspace({ initialJobs, initialStatus }: { initialJobs: RepairJob[]; initialStatus?: string }) {
  const [jobs, setJobs] = useState(initialJobs);
  const [tab, setTab] = useState<string>(TABS.some(t => t.key === initialStatus) ? initialStatus! : 'open');
  const [query, setQuery] = useState('');
  useEffect(() => setJobs(initialJobs), [initialJobs]);

  const searching = query.trim() !== '';
  const shown = useMemo(() => {
    if (!searching) return jobs.filter(TABS.find(t => t.key === tab)!.test);
    return jobs
      .map(job => ({ job, score: searchScore(query, job) }))
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(r => r.job);
  }, [jobs, tab, query, searching]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={Wrench}
        title="Repair Jobs"
        description={`${jobs.filter(isOpenJob).length} open, ${jobs.length} in total`}
        actions={
          <Button asChild>
            <Link href="/dashboard/jobs/new"><Plus className="mr-2 h-4 w-4" />New repair job</Link>
          </Button>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Find a job by name, phone, job number, model or IMEI"
          aria-label="Find a job"
          className="h-11 pl-10"
        />
      </div>

      {searching ? (
        <p className="text-sm text-muted-foreground">{shown.length} found in all jobs</p>
      ) : (
        <div className="inline-flex w-fit max-w-full overflow-x-auto rounded-xl border bg-muted/60 p-1">
          {TABS.map(t => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
                tab === t.key ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t.label} <span className="tabular-nums opacity-60">{jobs.filter(t.test).length}</span>
            </button>
          ))}
        </div>
      )}

      <JobsTable
        jobs={shown}
        emptyText={searching ? `No job matches "${query.trim()}"` : undefined}
        onChanged={updated => setJobs(all => all.map(j => (j.id === updated.id ? updated : j)))}
      />
    </div>
  );
}
