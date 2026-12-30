'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { ChevronDown, DollarSign, Loader2, MessageSquare, Phone } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { updateRepairJobStatus } from '@/lib/actions/repair-jobs';
import { balanceDue, depositTotal, isOpenJob, repairTotals } from '@/lib/repair-totals';
import type { JobStatus, RepairJob } from '@/lib/types';
import { formatMoney } from '@/lib/utils';
import { deviceName, nextStep, statusVariant, WORK_STATUSES } from './job-status';
import { ReadyTextDialog } from './ready-text-dialog';

interface JobsTableProps {
  jobs: RepairJob[];
  onChanged: (job: RepairJob) => void;
  emptyText?: string;
}

export function JobsTable({ jobs, onChanged, emptyText = 'No repair jobs here' }: JobsTableProps) {
  const { toast } = useToast();
  const [savingId, setSavingId] = useState<string | null>(null);
  const [readyJob, setReadyJob] = useState<RepairJob | null>(null);

  const setStatus = async (job: RepairJob, status: JobStatus) => {
    if (status === job.status) return;
    setSavingId(job.id);
    try {
      const result = await updateRepairJobStatus(job.id, status);
      if (!result.success) throw new Error(result.error);
      const updated = { ...job, status, updatedAt: new Date().toISOString() };
      onChanged(updated);
      if (status === 'Ready for Pickup') setReadyJob(updated);
      else toast({ title: `Job ${job.jobId}: ${status}` });
    } catch (error) {
      toast({ title: 'Status not changed', description: error instanceof Error ? error.message : undefined, variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  if (jobs.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          <p>{emptyText}</p>
          <Button variant="outline" className="mt-4" asChild>
            <Link href="/dashboard/jobs/new">New repair job</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="divide-y overflow-hidden">
        {jobs.map(job => {
          const open = isOpenJob(job);
          const step = open ? nextStep[job.status] : undefined;
          const deposit = depositTotal(job);
          const saving = savingId === job.id;
          return (
            <div key={job.id} data-testid={`job-${job.jobId}`} className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/40 md:flex-row md:items-center">
              <Link href={`/dashboard/jobs/${job.id}`} className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-bold tabular-nums">#{job.jobId}</span>
                  <span className="truncate font-medium">{job.customerName}</span>
                  {open && (job.priority === 'Urgent' || job.priority === 'High') && (
                    <Badge variant={job.priority === 'Urgent' ? 'danger' : 'warning'}>{job.priority}</Badge>
                  )}
                </div>
                <div className="truncate text-sm">{deviceName(job)} <span className="text-muted-foreground">· {job.problemDescription}</span></div>
                <div className="text-xs text-muted-foreground">
                  {[job.customerPhone, formatDistanceToNow(new Date(job.createdAt), { addSuffix: true })].filter(Boolean).join(' · ')}
                </div>
              </Link>

              <div className="flex items-center justify-between gap-3 md:justify-end">
                <div className="text-right md:w-28">
                  <div className="font-semibold tabular-nums">{formatMoney(job.totalAmount ?? repairTotals(job).totalAmount)}</div>
                  {open && deposit > 0 && <div className="text-xs text-muted-foreground">{formatMoney(balanceDue(job))} due</div>}
                </div>

                {open ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" disabled={saving} aria-label={`Change status of job ${job.jobId}, now ${job.status}`} className="rounded-full">
                        <Badge variant={statusVariant[job.status] ?? 'outline'} className="gap-1 whitespace-nowrap py-1">
                          {job.status}
                          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <ChevronDown className="h-3 w-3" />}
                        </Badge>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {WORK_STATUSES.map(status => (
                        <DropdownMenuItem key={status} disabled={status === job.status} onSelect={() => setStatus(job, status)}>
                          {status}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <Badge variant={statusVariant[job.status] ?? 'outline'}>{job.status}</Badge>
                )}
              </div>

              <div className="flex items-center gap-2 md:w-64 md:justify-end">
                {step && (
                  <Button size="sm" className="flex-1 md:flex-none" disabled={saving} onClick={() => setStatus(job, step.status)}>{step.label}</Button>
                )}
                {open && !step && (
                  <Button size="sm" className="flex-1 md:flex-none" asChild>
                    <Link href={`/dashboard/jobs/${job.id}?pay=1`}><DollarSign className="mr-1 h-4 w-4" />Take payment</Link>
                  </Button>
                )}
                {job.status === 'Ready for Pickup' && (
                  <Button variant="outline" size="sm" onClick={() => setReadyJob(job)} aria-label={`Text ${job.customerName}`}><MessageSquare className="h-4 w-4" /></Button>
                )}
                {job.customerPhone && (
                  <Button variant="ghost" size="sm" asChild>
                    <a href={`tel:${job.customerPhone}`} aria-label={`Call ${job.customerName}`}><Phone className="h-4 w-4" /></a>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </Card>
      <ReadyTextDialog job={readyJob} onClose={() => setReadyJob(null)} />
    </>
  );
}
