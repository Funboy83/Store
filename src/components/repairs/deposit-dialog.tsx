'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/invoices/money-input';
import { addRepairDeposit } from '@/lib/actions/repair-jobs';
import { balanceDue, depositTotal } from '@/lib/repair-totals';
import type { RepairJob, RepairPaymentMethod } from '@/lib/types';
import { formatMoney } from '@/lib/utils';
import { PaymentMethodButtons } from './payment-method-buttons';

interface DepositDialogProps {
  job: RepairJob;
  /** 'take' records money received, 'return' gives held deposit money back */
  mode: 'take' | 'return';
  onClose: () => void;
  onSaved: () => void;
}

export function DepositDialog({ job, mode, onClose, onSaved }: DepositDialogProps) {
  const held = depositTotal(job);
  const max = mode === 'take' ? balanceDue(job) : held;
  const [amount, setAmount] = useState(mode === 'take' ? 0 : held);
  const [method, setMethod] = useState<RepairPaymentMethod>('cash');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await addRepairDeposit(job.id, mode === 'take' ? amount : -amount, method);
      if (result.success) onSaved();
      else setError(result.error || 'Not saved.');
    } catch {
      setError('Not saved. Check the internet and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => !open && !saving && onClose()}>
      <DialogContent className="max-w-md" confirmClose="typing">
        <DialogHeader>
          <DialogTitle>{mode === 'take' ? 'Take a deposit' : 'Give the deposit back'}</DialogTitle>
          <DialogDescription>
            {mode === 'take' ? `Up to ${formatMoney(max)} is still due on job ${job.jobId}.` : `The store is holding ${formatMoney(held)} for job ${job.jobId}.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="deposit-amount">Amount</Label>
          <MoneyInput id="deposit-amount" label="Amount" value={amount || undefined} onChange={setAmount} className="h-12 text-lg font-semibold" />
        </div>
        <PaymentMethodButtons value={method} onChange={setMethod} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || amount <= 0 || amount > max} variant={mode === 'return' ? 'destructive' : 'default'}>
            {saving ? 'Saving...' : mode === 'take' ? `Save ${formatMoney(amount)} deposit` : `Give back ${formatMoney(amount)}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
