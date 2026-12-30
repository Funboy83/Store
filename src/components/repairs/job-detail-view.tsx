'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { Ban, CheckCircle2, DollarSign, Edit, Eye, EyeOff, MessageSquare, Phone, Plus, Printer, RotateCcw, Save, Tag, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MoneyInput } from '@/components/invoices/money-input';
import { PartPickerModal } from '@/components/parts/part-picker-modal';
import { confirmChange } from '@/components/shared/confirm-change';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes';
import { useToast } from '@/hooks/use-toast';
import { getParts } from '@/lib/actions/parts';
import { addPartToJob, cancelRepairJob, removePartFromJob, updateRepairJob, updateRepairJobStatus } from '@/lib/actions/repair-jobs';
import { normalizeImei } from '@/lib/imei';
import { buildRepairLabelHtml, buildRepairReceiptHtml, buildRepairSlipHtml, type InvoicePrintData } from '@/lib/print-templates';
import { openPrintWindow } from '@/lib/print-window';
import { balanceDue, depositTotal, isOpenJob, repairTotals } from '@/lib/repair-totals';
import type { JobStatus, Part, RepairJob, UsedPart } from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';
import { DepositDialog } from './deposit-dialog';
import { deviceName, PAYMENT_METHODS, statusVariant, WORK_STATUSES } from './job-status';
import { ReadyTextDialog } from './ready-text-dialog';
import { ServiceSelector } from './service-selector';
import { TakePaymentDialog } from './take-payment';

interface JobDetailViewProps {
  job: RepairJob;
  justCreated?: boolean;
  openPayment?: boolean;
}

/** What the Edit form can change */
const editable = (job: RepairJob) => ({
  deviceMake: job.deviceMake,
  deviceModel: job.deviceModel,
  imei: job.imei || '',
  passcode: job.passcode || '',
  problemDescription: job.problemDescription,
  estimatedCost: job.estimatedCost,
  usedServices: job.usedServices,
});

export function JobDetailView({ job: savedJob, justCreated, openPayment }: JobDetailViewProps) {
  const { toast } = useToast();
  const router = useRouter();
  const [job, setJob] = useState(savedJob);
  useEffect(() => setJob(savedJob), [savedJob]);

  const [draft, setDraft] = useState<ReturnType<typeof editable> | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPasscode, setShowPasscode] = useState(false);
  const [readyOpen, setReadyOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(!!openPayment && isOpenJob(savedJob));
  const [depositMode, setDepositMode] = useState<'take' | 'return' | null>(null);
  const [parts, setParts] = useState<Part[] | null>(null);
  const [notes, setNotes] = useState({ technicianNotes: '', internalNotes: '' });

  const open = isOpenJob(job);
  const { partsPrice, laborCost, totalAmount } = repairTotals(job);
  const price = job.totalAmount ?? totalAmount;
  const deposit = depositTotal(job);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(editable(job));
  useUnsavedChanges(dirty);

  /** Runs one saved change; shows why when it fails. */
  const save = async (action: () => Promise<{ success: boolean; error?: string }>, change: Partial<RepairJob>, done?: string) => {
    setBusy(true);
    try {
      const result = await action();
      if (!result.success) throw new Error(result.error);
      setJob(current => ({ ...current, ...change, updatedAt: new Date().toISOString() }));
      if (done) toast({ title: done });
      router.refresh();
      return true;
    } catch (error) {
      toast({ title: 'Not saved', description: error instanceof Error ? error.message : undefined, variant: 'destructive' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: JobStatus) => {
    if (status === job.status) return;
    const ok = await save(() => updateRepairJobStatus(job.id, status), { status });
    if (ok && status === 'Ready for Pickup') setReadyOpen(true);
  };

  const saveEdit = async () => {
    if (!draft) return;
    if (!draft.deviceModel.trim() || !draft.problemDescription.trim()) {
      toast({ title: 'Model and problem are needed', variant: 'destructive' });
      return;
    }
    const next = { ...draft, imei: normalizeImei(draft.imei) };
    const newPrice = repairTotals({ ...job, ...next }).totalAmount;
    const ok = await confirmChange({
      title: newPrice !== totalAmount ? 'Change the price?' : 'Save these changes?',
      description: newPrice !== totalAmount
        ? `Job ${job.jobId} goes from ${formatMoney(totalAmount)} to ${formatMoney(newPrice)}.`
        : `This replaces what is saved for job ${job.jobId}.`,
      action: newPrice !== totalAmount ? 'Change price' : 'Save changes',
    });
    if (!ok) return;
    if (await save(() => updateRepairJob(job.id, next), next, 'Job saved')) setDraft(null);
  };

  const addNote = async (field: 'technicianNotes' | 'internalNotes') => {
    const note = notes[field].trim();
    if (!note) return;
    const list = [...job[field], note];
    if (await save(() => updateRepairJob(job.id, { [field]: list }), { [field]: list })) setNotes(n => ({ ...n, [field]: '' }));
  };

  const openParts = async () => {
    setBusy(true);
    try {
      setParts(await getParts());
    } catch {
      toast({ title: 'Could not load parts', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const addPart = (part: Part) => {
    const existing = job.usedParts.find(p => p.partId === part.id);
    const usedParts: UsedPart[] = existing
      ? job.usedParts.map(p => (p.partId === part.id ? { ...p, quantity: p.quantity + 1, total: (p.quantity + 1) * p.price } : p))
      : [...job.usedParts, { partId: part.id, partName: part.name, quantity: 1, cost: part.avgCost || 0, price: part.price || 0, total: part.price || 0 }];
    return save(() => addPartToJob(job.id, part.id, 1), { usedParts }, `${part.name} added, 1 taken from stock`);
  };

  const removePart = async (part: UsedPart) => {
    const ok = await confirmChange({
      title: `Take off 1 ${part.partName}?`,
      description: 'It goes back into your parts stock.',
      action: 'Take off',
      destructive: true,
    });
    if (!ok) return;
    const usedParts = job.usedParts
      .map(p => (p.partId === part.partId ? { ...p, quantity: p.quantity - 1, total: (p.quantity - 1) * p.price } : p))
      .filter(p => p.quantity > 0);
    await save(() => removePartFromJob(job.id, part.partId, 1), { usedParts }, 'Part put back in stock');
  };

  const cancelJob = async () => {
    if (deposit > 0) {
      toast({ title: 'Give the deposit back first', description: `The store is holding ${formatMoney(deposit)} for this job.` });
      setDepositMode('return');
      return;
    }
    const hasParts = job.usedParts.length > 0;
    const ok = await confirmChange({
      title: `Cancel job ${job.jobId}?`,
      description: `${hasParts ? 'The parts on it go back into stock. ' : ''}The job moves to Cancelled and you can reopen it later.`,
      action: 'Yes, cancel the job',
      destructive: true,
    });
    if (!ok) return;
    await save(() => cancelRepairJob(job.id, hasParts), { status: 'Cancelled', passcode: '', usedParts: [] }, 'Job cancelled');
  };

  const printed = (ok: boolean) => {
    if (!ok) toast({ title: 'The print window was blocked', description: 'Allow pop-ups for this site, then print again.', variant: 'destructive' });
  };
  const slip = {
    jobId: job.jobId,
    customerName: job.customerName,
    customerPhone: job.customerPhone,
    device: deviceName(job),
    imei: job.imei || job.serialNumber,
    problem: job.problemDescription,
    conditions: job.deviceConditions,
    price,
    deposit,
    createdAt: job.createdAt,
  };

  const printReceipt = (paid: RepairJob) => {
    const total = paid.totalAmount ?? totalAmount;
    const extra = Math.round((total - partsPrice - laborCost) * 100) / 100;
    const services = job.usedServices.map(s => ({ serviceName: s.serviceName, quantity: s.quantity, price: s.price, total: s.total }));
    if (services.length > 0 && extra !== 0) services.push({ serviceName: extra < 0 ? 'Discount' : 'Repair Service', quantity: 1, price: extra, total: extra });
    const receipt: InvoicePrintData = {
      jobId: job.jobId,
      invoiceNumber: job.jobId,
      customerName: job.customerName,
      customerPhone: job.customerPhone,
      deviceInfo: deviceName(job),
      problemDescription: job.problemDescription,
      laborCost: Math.round((total - partsPrice) * 100) / 100,
      partsCost: partsPrice,
      totalAmount: total,
      paymentMethod: PAYMENT_METHODS.find(m => m.value === paid.paymentMethod)?.label ?? 'Paid',
      paidAmount: total,
      profit: 0,
      createdAt: paid.paidAt || job.createdAt,
      usedParts: job.usedParts.map(p => ({ partName: p.partName, quantity: p.quantity, cost: p.price, total: p.price * p.quantity })),
      usedServices: services,
    };
    printed(openPrintWindow(settings => buildRepairReceiptHtml(receipt, settings)));
  };

  const field = (key: 'deviceMake' | 'deviceModel' | 'imei' | 'passcode', label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`edit-${key}`}>{label}</Label>
      <Input id={`edit-${key}`} autoComplete="off" value={draft![key]} onChange={e => setDraft({ ...draft!, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="space-y-5">
      {justCreated && open && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          <CheckCircle2 className="h-5 w-5" />
          <span className="min-w-0 flex-1 font-medium">Job {job.jobId} is saved. Print the slip for the customer and the label for the phone.</span>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold sm:text-3xl">#{job.jobId} {deviceName(job)}</h1>
            <Badge variant={statusVariant[job.status] ?? 'outline'}>{job.status}</Badge>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-muted-foreground">
            <span className="font-medium text-foreground">{job.customerName}</span>
            {job.customerPhone && <a href={`tel:${job.customerPhone}`} className="inline-flex items-center gap-1 hover:underline"><Phone className="h-3.5 w-3.5" />{job.customerPhone}</a>}
            <span className="text-sm">Checked in {formatDistanceToNow(new Date(job.createdAt), { addSuffix: true })}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!job.isPaid && <Button variant="outline" onClick={() => printed(openPrintWindow(settings => buildRepairSlipHtml(slip, settings)))}><Printer className="mr-2 h-4 w-4" />Slip</Button>}
          {!job.isPaid && <Button variant="outline" onClick={() => printed(openPrintWindow(settings => buildRepairLabelHtml(slip, settings)))}><Tag className="mr-2 h-4 w-4" />Label</Button>}
          {job.isPaid && <Button variant="outline" onClick={() => printReceipt(job)}><Printer className="mr-2 h-4 w-4" />Receipt</Button>}
          {open && <Button onClick={() => setPayOpen(true)} disabled={busy || !!draft}><DollarSign className="mr-1 h-4 w-4" />Take payment</Button>}
          {job.status === 'Cancelled' && (
            <Button variant="outline" disabled={busy} onClick={() => save(() => updateRepairJobStatus(job.id, 'Pending'), { status: 'Pending' }, 'Job reopened')}><RotateCcw className="mr-2 h-4 w-4" />Reopen job</Button>
          )}
        </div>
      </div>

      {open && (
        <div className="space-y-2">
          <div role="group" aria-label="Status" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {WORK_STATUSES.map(status => (
              <button
                key={status}
                type="button"
                aria-pressed={job.status === status}
                disabled={busy}
                onClick={() => setStatus(status)}
                className={cn(
                  'rounded-xl border px-3 py-3 text-sm font-medium transition-all disabled:opacity-60',
                  job.status === status ? 'border-primary bg-primary text-primary-foreground shadow-soft' : 'bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                )}
              >
                {status}
              </button>
            ))}
          </div>
          {job.status === 'Ready for Pickup' && (
            <Button variant="outline" onClick={() => setReadyOpen(true)}><MessageSquare className="mr-2 h-4 w-4" />Text {job.customerName}</Button>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Repair</CardTitle>
              {open && !draft && <Button variant="outline" size="sm" onClick={() => setDraft(editable(job))}><Edit className="mr-2 h-4 w-4" />Edit</Button>}
            </CardHeader>
            <CardContent className="space-y-4">
              {draft ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {field('deviceMake', 'Make')}
                    {field('deviceModel', 'Model')}
                    {field('imei', 'IMEI or serial')}
                    {field('passcode', 'Passcode')}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-problem">Problem</Label>
                    <Textarea id="edit-problem" rows={3} value={draft.problemDescription} onChange={e => setDraft({ ...draft, problemDescription: e.target.value })} />
                  </div>
                  <div className="max-w-48 space-y-1.5">
                    <Label htmlFor="edit-price">Quoted price</Label>
                    <MoneyInput id="edit-price" label="Quoted price" value={draft.estimatedCost} onChange={estimatedCost => setDraft({ ...draft, estimatedCost })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Services <span className="font-normal text-muted-foreground">(optional, these replace the quoted price)</span></Label>
                    <ServiceSelector selectedServices={draft.usedServices} onServicesChange={usedServices => setDraft({ ...draft, usedServices })} />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={async () => {
                        if (dirty && !(await confirmChange({ title: 'Discard your changes?', description: "What you changed isn't saved yet.", action: 'Discard', destructive: true }))) return;
                        setDraft(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button onClick={saveEdit} disabled={busy || !dirty}><Save className="mr-2 h-4 w-4" />Save</Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-lg">{job.problemDescription}</p>
                  <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    {(job.imei || job.serialNumber) && (
                      <div><dt className="text-muted-foreground">IMEI or serial</dt><dd className="font-mono">{[job.imei, job.serialNumber].filter(Boolean).join(' / ')}</dd></div>
                    )}
                    {job.passcode && (
                      <div>
                        <dt className="text-muted-foreground">Passcode</dt>
                        <dd className="flex items-center gap-2 font-mono text-base">
                          {showPasscode ? job.passcode : '••••••'}
                          <button type="button" onClick={() => setShowPasscode(s => !s)} aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'} className="text-muted-foreground hover:text-foreground">
                            {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </dd>
                      </div>
                    )}
                    {job.deviceConditions.length > 0 && (
                      <div className="sm:col-span-2">
                        <dt className="mb-1 text-muted-foreground">Condition at check-in</dt>
                        <dd className="flex flex-wrap gap-1.5">{job.deviceConditions.map(c => <Badge key={c} variant="outline">{c}</Badge>)}</dd>
                      </div>
                    )}
                  </dl>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Notes</CardTitle></CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              {([['technicianNotes', 'Repair notes', 'Add a repair note'], ['internalNotes', 'Private notes', 'Add a private note']] as const).map(([key, title, placeholder]) => (
                <div key={key} className="space-y-2">
                  <p className="text-sm font-medium">{title}</p>
                  {job[key].map((note, i) => <p key={i} className="rounded-lg bg-muted p-3 text-sm">{note}</p>)}
                  {open && (
                    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); addNote(key); }}>
                      <Input aria-label={placeholder} placeholder={placeholder} value={notes[key]} onChange={e => setNotes({ ...notes, [key]: e.target.value })} />
                      <Button type="submit" size="icon" variant="outline" disabled={busy} aria-label={`Save ${title.toLowerCase()}`}><Plus className="h-4 w-4" /></Button>
                    </form>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Price</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {job.usedServices.map(s => (
                <div key={s.serviceId} className="flex justify-between gap-3 text-sm"><span>{s.serviceName}{s.quantity > 1 && ` x${s.quantity}`}</span><span className="tabular-nums">{formatMoney(s.total)}</span></div>
              ))}
              {job.usedServices.length > 0 && partsPrice > 0 && (
                <div className="flex justify-between text-sm"><span>Parts</span><span className="tabular-nums">{formatMoney(partsPrice)}</span></div>
              )}
              <div className="flex justify-between text-xl font-bold"><span>Total</span><span className="tabular-nums">{formatMoney(price)}</span></div>
              {open && price !== job.estimatedCost && <p className="text-sm text-amber-700">You quoted {formatMoney(job.estimatedCost)}.</p>}
              {deposit > 0 && <div className="flex justify-between text-sm text-muted-foreground"><span>Deposit paid</span><span className="tabular-nums">-{formatMoney(deposit)}</span></div>}
              {open && deposit > 0 && <div className="flex justify-between font-semibold"><span>Due at pickup</span><span className="tabular-nums">{formatMoney(balanceDue(job))}</span></div>}
              {open && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {balanceDue(job) > 0 && <Button size="sm" variant="outline" disabled={busy || !!draft} onClick={() => setDepositMode('take')}><Plus className="mr-1 h-4 w-4" />Deposit</Button>}
                  {deposit > 0 && <Button size="sm" variant="ghost" disabled={busy || !!draft} onClick={() => setDepositMode('return')}>Give deposit back</Button>}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Parts used</CardTitle>
              {open && <Button variant="outline" size="sm" onClick={openParts} disabled={busy}><Plus className="mr-1 h-4 w-4" />Add part</Button>}
            </CardHeader>
            <CardContent className="space-y-3">
              {job.usedParts.length === 0 && <p className="text-sm text-muted-foreground">None yet. Adding a part takes it from stock{job.usedServices.length === 0 ? ' and keeps the quoted price' : ''}.</p>}
              {job.usedParts.map(part => (
                <div key={part.partId} className="flex items-center gap-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{part.partName}{part.quantity > 1 && ` x${part.quantity}`}</div>
                    <div className="text-xs text-muted-foreground">Cost {formatMoney(part.cost * part.quantity)}, price {formatMoney(part.price * part.quantity)}</div>
                  </div>
                  {open && <Button variant="ghost" size="icon" disabled={busy} onClick={() => removePart(part)} aria-label={`Take off ${part.partName}`}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div>
              ))}
            </CardContent>
          </Card>

          {open && !draft && (
            <Button variant="ghost" className="w-full text-destructive hover:text-destructive" disabled={busy} onClick={cancelJob}><Ban className="mr-2 h-4 w-4" />Cancel job</Button>
          )}
        </div>
      </div>

      <PartPickerModal open={parts !== null} onOpenChange={o => !o && setParts(null)} parts={parts ?? []} onPartSelected={addPart} title="Add a part" description="One is taken from stock right away." />
      <ReadyTextDialog job={readyOpen ? job : null} onClose={() => setReadyOpen(false)} />
      {depositMode && <DepositDialog job={job} mode={depositMode} onClose={() => setDepositMode(null)} onSaved={() => { setDepositMode(null); router.refresh(); }} />}
      {payOpen && (
        <TakePaymentDialog
          job={job}
          onClose={() => { setPayOpen(false); router.refresh(); }}
          onPaid={setJob}
          onPrint={printReceipt}
        />
      )}
    </div>
  );
}
