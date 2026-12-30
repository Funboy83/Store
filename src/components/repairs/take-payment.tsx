'use client';

import { useState } from 'react';
import { CheckCircle2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/invoices/money-input';
import { generateRepairInvoice } from '@/lib/actions/repair-jobs';
import { depositTotal, repairTotals } from '@/lib/repair-totals';
import { todayIso } from '@/lib/warranty-utils';
import type { RepairJob, RepairPaymentMethod } from '@/lib/types';
import { formatMoney } from '@/lib/utils';
import { PaymentMethodButtons } from './payment-method-buttons';
import { deviceName } from './job-status';

interface TakePaymentDialogProps {
  job: RepairJob;
  onClose: () => void;
  /** The job as it is once paid */
  onPaid: (job: RepairJob) => void;
  onPrint: (job: RepairJob) => void;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** One screen for pickup: check the price, pick how they pay, done. */
export function TakePaymentDialog({ job, onClose, onPaid, onPrint }: TakePaymentDialogProps) {
  const { partsPrice, laborCost, totalAmount } = repairTotals(job);
  const deposit = depositTotal(job);
  const quoted = job.estimatedCost || 0;
  const [price, setPrice] = useState(totalAmount);
  const [method, setMethod] = useState<RepairPaymentMethod>('cash');
  const [cash, setCash] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [paid, setPaid] = useState<{ job: RepairJob; invoiceNumber: string } | null>(null);

  const due = cents(price - deposit);
  const short = method === 'cash' && cash !== undefined && cash > 0 && cash < due;
  const change = method === 'cash' && cash ? cents(cash - due) : 0;

  const pay = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await generateRepairInvoice(job.id, { paymentMethod: method, finalPrice: price, today: todayIso() });
      if (!result.success) {
        setError(result.error || 'Payment not saved.');
        return;
      }
      const updated: RepairJob = { ...job, status: 'Paid', isPaid: true, passcode: '', totalAmount: price, paymentMethod: method, invoiceId: result.invoiceId, paidAt: new Date().toISOString() };
      setPaid({ job: updated, invoiceNumber: result.invoiceNumber || '' });
      onPaid(updated);
    } catch {
      setError('Could not reach the store data. Refresh the page to check whether the payment was saved before trying again.');
    } finally {
      setSaving(false);
    }
  };

  if (paid) {
    return (
      <Dialog open onOpenChange={open => !open && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-emerald-600" /> Paid</DialogTitle>
            <DialogDescription>Invoice {paid.invoiceNumber} is saved and job {job.jobId} is closed.</DialogDescription>
          </DialogHeader>
          {change > 0 && <p className="rounded-xl bg-muted p-4 text-lg font-semibold">Change to give back: {formatMoney(change)}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onPrint(paid.job)}><Printer className="mr-2 h-4 w-4" />Print receipt</Button>
            <Button onClick={onClose}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={open => !open && !saving && onClose()}>
      <DialogContent className="max-w-md" confirmClose="typing">
        <DialogHeader>
          <DialogTitle>Take payment for job {job.jobId}</DialogTitle>
          <DialogDescription>{job.customerName}, {deviceName(job)}. This also closes the job.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="final-price">Price</Label>
          <MoneyInput id="final-price" label="Price" value={price} onChange={setPrice} className="h-12 text-lg font-semibold" />
          {(job.usedServices.length > 0 || partsPrice > 0) && (
            <p className="text-xs text-muted-foreground">Labor {formatMoney(laborCost)} + parts {formatMoney(partsPrice)}</p>
          )}
          {quoted > 0 && quoted !== price && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-amber-700">
              You quoted {formatMoney(quoted)}.
              <Button type="button" size="sm" variant="outline" onClick={() => setPrice(quoted)}>Charge the quote</Button>
            </p>
          )}
        </div>

        <div className="space-y-1 rounded-xl bg-muted/60 p-4">
          {deposit > 0 && (
            <div className="flex justify-between text-sm text-muted-foreground"><span>Deposit already paid</span><span>-{formatMoney(deposit)}</span></div>
          )}
          <div className="flex justify-between text-xl font-bold"><span>Due now</span><span className="tabular-nums">{formatMoney(Math.max(0, due))}</span></div>
        </div>

        {due > 0 && <PaymentMethodButtons value={method} onChange={setMethod} />}
        {due > 0 && method === 'cash' && (
          <div className="space-y-2">
            <Label htmlFor="cash-received">Cash received <span className="font-normal text-muted-foreground">(only if you need the change)</span></Label>
            <MoneyInput id="cash-received" label="Cash received" value={cash} onChange={setCash} placeholder={due.toFixed(2)} />
            {short && <p className="text-sm text-destructive">That is less than {formatMoney(due)}.</p>}
            {change > 0 && <p className="text-sm font-medium">Change to give back: {formatMoney(change)}</p>}
          </div>
        )}

        {due < 0 && <p role="alert" className="text-sm text-destructive">The deposit is more than the price. Give {formatMoney(-due)} back on the job page first.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button size="lg" onClick={pay} disabled={saving || short || due < 0}>
            {saving ? 'Saving...' : due > 0 ? `Take ${formatMoney(due)}` : 'Close job'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
