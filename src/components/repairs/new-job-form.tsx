'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Check, ChevronDown, Save, Smartphone, Stethoscope, User, Wrench, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/layout/page-header';
import { MoneyInput } from '@/components/invoices/money-input';
import { CustomerPicker } from '@/components/shared/party-pickers';
import { useToast } from '@/hooks/use-toast';
import { lookupImei } from '@/lib/actions/imei-lookup';
import { createRepairJob } from '@/lib/actions/repair-jobs';
import { isValidImeiOrSerial, normalizeImei } from '@/lib/imei';
import { COMMON_PROBLEMS, guessMake, usualPrice, type PastPrice } from '@/lib/repair-pricing';
import type { Customer, DeviceCondition, RepairPaymentMethod } from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';
import { daysLeft, warrantyState } from '@/lib/warranty-utils';
import { PaymentMethodButtons } from './payment-method-buttons';

const CONDITIONS: DeviceCondition[] = [
  'Scratched Screen', 'Cracked Screen', 'Dented Corner', 'Water Damage', 'Battery Issues',
  'Charging Port Damage', 'Button Not Working', 'Speaker Issues', 'Camera Issues', 'Other',
];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

function StepTitle({ step, icon: Icon, title, done }: { step: number; icon: LucideIcon; title: string; done: boolean }) {
  return (
    <CardTitle className="flex items-center gap-3">
      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors', done ? 'bg-emerald-500 text-white' : 'bg-accent text-accent-foreground')}>
        {done ? <Check className="h-4 w-4" /> : step}
      </span>
      <Icon className="h-5 w-5 text-muted-foreground" />
      <span>{title}</span>
    </CardTitle>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-all',
        on ? 'border-primary bg-accent text-accent-foreground ring-2 ring-primary/15' : 'border-input bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
      )}
    >
      {on && <Check className="h-3.5 w-3.5" />}
      {children}
    </button>
  );
}

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter(i => i !== item) : [...list, item]);

interface NewJobFormProps {
  customers: Customer[];
  models: { make: string; model: string }[];
  prices: PastPrice[];
  initialCustomerId?: string;
}

export function NewJobForm({ customers: savedCustomers, models, prices, initialCustomerId }: NewJobFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const [added, setAdded] = useState<Customer[]>([]);
  const customers = useMemo(() => [...added, ...savedCustomers.filter(c => !added.some(a => a.id === c.id))], [added, savedCustomers]);
  const [customerId, setCustomerId] = useState(initialCustomerId ?? '');
  const customer = customers.find(c => c.id === customerId);

  const [model, setModel] = useState('');
  const [typedMake, setTypedMake] = useState<string | null>(null);
  const [imei, setImei] = useState('');
  const [imeiNote, setImeiNote] = useState('');
  const [passcode, setPasscode] = useState('');
  const [conditions, setConditions] = useState<DeviceCondition[]>([]);
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>('Medium');
  const [moreOpen, setMoreOpen] = useState(false);

  const [problems, setProblems] = useState<string[]>([]);
  const [details, setDetails] = useState('');
  // undefined until someone types a price; until then the usual price is used
  const [typedPrice, setTypedPrice] = useState<number | undefined>(undefined);
  const [deposit, setDeposit] = useState(0);
  const [depositMethod, setDepositMethod] = useState<RepairPaymentMethod>('cash');

  const known = models.find(m => m.model.toLowerCase() === model.trim().toLowerCase());
  const make = typedMake ?? (known?.make || guessMake(model) || '');
  const usual = useMemo(() => usualPrice(prices, make, model, problems), [prices, make, model, problems]);
  const price = typedPrice ?? usual?.price;
  const problemText = [...problems, details.trim()].filter(Boolean).join(', ');

  const checkImei = async () => {
    const code = normalizeImei(imei);
    if (!isValidImeiOrSerial(code)) return setImeiNote('');
    try {
      const found = await lookupImei(code);
      const unit = found?.units[0];
      if (unit?.model) {
        setModel(current => current || unit.model);
        setTypedMake(current => current ?? unit.brand ?? null);
      }
      const w = found?.warranties.find(x => x.status === 'active') || found?.warranties[0];
      const state = w && warrantyState(w);
      const repairs = found?.events.filter(e => e.kind === 'Repair').length ?? 0;
      setImeiNote(
        [
          w && (state === 'Active' || state === 'Expiring soon')
            ? `Under store warranty until ${w.endDate} (${daysLeft(w.endDate)} days left), sold to ${w.customerName}.`
            : w ? `Store warranty ended ${w.endDate}.` : unit ? 'Sold or stocked by the store, no warranty.' : 'Not a phone from this store.',
          repairs > 0 && `Repaired here ${repairs} time${repairs > 1 ? 's' : ''} before.`,
        ].filter(Boolean).join(' ')
      );
    } catch {
      setImeiNote('Could not check this IMEI.');
    }
  };

  const missing = [
    !customer && 'Customer',
    !model.trim() && 'Model',
    !make.trim() && 'Make',
    !problemText && 'Problem',
    price === undefined && 'Price',
    price !== undefined && deposit > price && 'Deposit is more than the price',
  ].filter((m): m is string => !!m);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // The "new customer" pop-up has its own form, and React passes its submit up to this one
    if (e.target !== e.currentTarget) return;
    if (missing.length > 0 || !customer || price === undefined) {
      toast({ title: 'Not finished yet', description: `Still needed: ${missing.join(', ')}`, variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const result = await createRepairJob({
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: customer.phone || '',
        deviceMake: make.trim(),
        deviceModel: model.trim(),
        imei: normalizeImei(imei),
        passcode: passcode.trim(),
        problems,
        problemDescription: problemText,
        estimatedCost: price,
        deviceConditions: conditions,
        priority,
        deposit: deposit > 0 ? { amount: deposit, method: depositMethod } : undefined,
      });
      if (!result.success) throw new Error(result.error);
      router.push(`/dashboard/jobs/${result.id}?new=1`);
    } catch (error) {
      toast({ title: 'Job not created', description: error instanceof Error ? error.message : undefined, variant: 'destructive' });
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader icon={Wrench} title="New Repair Job" description="Who, which phone, what's wrong." />

      <form
        onSubmit={submit}
        // Scanners press Enter after the code; that must not create the job
        onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.currentTarget.contains(e.target)) e.preventDefault(); }}
        className="space-y-4"
      >
        <Card>
          <CardHeader><StepTitle step={1} icon={User} title="Customer" done={!!customer} /></CardHeader>
          <CardContent>
            <CustomerPicker
              id="customer"
              customers={customers}
              value={customerId}
              onChange={setCustomerId}
              onCreated={c => setAdded(list => [c, ...list])}
              renderSelected={item => <span>{item.name}{item.phone && <span className="ml-2 text-muted-foreground">{item.phone}</span>}</span>}
            />
            {customer && !customer.phone && <p className="mt-2 text-sm text-amber-700">No phone number, so you won&apos;t be able to text when it&apos;s ready.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><StepTitle step={2} icon={Smartphone} title="Phone" done={!!(model.trim() && make.trim())} /></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="deviceModel">Model</Label>
              <Input id="deviceModel" list="repair-models" autoComplete="off" value={model} onChange={e => setModel(e.target.value)} placeholder="iPhone 15 Pro" />
              <datalist id="repair-models">{models.map(m => <option key={m.model} value={m.model}>{m.make}</option>)}</datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="deviceMake">Make</Label>
              <Input id="deviceMake" autoComplete="off" value={make} onChange={e => setTypedMake(e.target.value)} placeholder="Fills in from the model" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="passcode">Passcode <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input id="passcode" autoComplete="off" value={passcode} onChange={e => setPasscode(e.target.value)} placeholder="To test the phone" />
              <p className="text-xs text-muted-foreground">Erased when the job is paid or cancelled.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="imei">IMEI or serial <span className="font-normal text-muted-foreground">(optional, scan or type)</span></Label>
              <Input id="imei" autoComplete="off" value={imei} onChange={e => setImei(e.target.value)} onBlur={checkImei} onKeyDown={e => e.key === 'Enter' && checkImei()} />
              {imeiNote && <p className="text-xs text-muted-foreground">{imeiNote}</p>}
            </div>

            <div className="sm:col-span-2">
              <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(o => !o)} className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                <ChevronDown className={cn('h-4 w-4 transition-transform', moreOpen && 'rotate-180')} />
                Condition and priority{conditions.length > 0 && ` (${conditions.length})`}
              </button>
              {moreOpen && (
                <div className="mt-3 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {CONDITIONS.map(c => <Chip key={c} on={conditions.includes(c)} onClick={() => setConditions(list => toggle(list, c))}>{c}</Chip>)}
                  </div>
                  <div role="radiogroup" aria-label="Priority" className="grid max-w-md grid-cols-4 gap-1 rounded-xl border bg-muted/60 p-1">
                    {PRIORITIES.map(level => (
                      <button
                        key={level}
                        type="button"
                        role="radio"
                        aria-checked={priority === level}
                        onClick={() => setPriority(level)}
                        className={cn('rounded-lg py-1.5 text-sm font-medium', priority === level ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground')}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><StepTitle step={3} icon={Stethoscope} title="Problem and price" done={!!problemText && price !== undefined} /></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {COMMON_PROBLEMS.map(p => <Chip key={p} on={problems.includes(p)} onClick={() => setProblems(list => toggle(list, p))}>{p}</Chip>)}
            </div>
            <Input aria-label="Other problem or details" value={details} onChange={e => setDetails(e.target.value)} placeholder="Something else, or more details" />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="price">Price</Label>
                <MoneyInput id="price" label="Price" value={price} onChange={setTypedPrice} className="h-12 text-lg font-semibold" />
                {usual && (typedPrice === undefined || typedPrice === usual.price) && <p className="text-xs text-muted-foreground">{usual.note}</p>}
                {usual && typedPrice !== undefined && typedPrice !== usual.price && (
                  <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setTypedPrice(undefined)}>Use your usual {formatMoney(usual.price)}</button>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="deposit">Deposit <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <MoneyInput id="deposit" label="Deposit" value={deposit || undefined} onChange={setDeposit} className="h-12 text-lg" />
              </div>
            </div>
            {deposit > 0 && (
              <div className="space-y-1.5">
                <Label>Deposit paid by</Label>
                <PaymentMethodButtons value={depositMethod} onChange={setDepositMethod} />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="sticky bottom-20 z-20 flex flex-col gap-3 rounded-2xl border bg-background/95 p-3 shadow-lift backdrop-blur sm:flex-row sm:items-center md:bottom-4">
          <div className="min-w-0 flex-1 px-1 text-sm">
            {missing.length === 0 ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700"><Check className="h-4 w-4" /> Ready to create</span>
            ) : (
              <span className="flex items-start gap-1.5 text-amber-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>Still needed: {missing.join(', ')}</span></span>
            )}
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={saving}><Save className="mr-2 h-4 w-4" />{saving ? 'Creating...' : 'Create job'}</Button>
        </div>
      </form>
    </div>
  );
}
