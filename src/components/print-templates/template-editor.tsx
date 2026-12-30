'use client';

import { useDeferredValue, useId, useMemo, useState, type ReactNode } from 'react';
import { Printer, RotateCcw, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/layout/page-header';
import { confirmChange } from '@/components/shared/confirm-change';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes';
import { useToast } from '@/hooks/use-toast';
import { savePrintSettings } from '@/lib/actions/print-settings';
import { sampleInvoice, sampleReceipt, sampleSlip } from '@/lib/print-samples';
import { DEFAULT_PRINT_SETTINGS, LABEL_SIZES, printSettingsSchema, type PrintSection, type PrintSettings } from '@/lib/print-settings';
import { buildInvoiceHtml, buildRepairLabelHtml, buildRepairReceiptHtml, buildRepairSlipHtml } from '@/lib/print-templates';
import { openPrintWindow } from '@/lib/print-window';
import { LogoField } from './logo-field';
import { PaperPreview } from './paper-preview';

type Paper = Exclude<PrintSection, 'shop'>;

const PAPERS: { id: Paper; name: string; build: (settings: PrintSettings) => string }[] = [
  { id: 'invoice', name: 'Sale invoice', build: s => buildInvoiceHtml(sampleInvoice(), s) },
  { id: 'receipt', name: 'Repair receipt', build: s => buildRepairReceiptHtml(sampleReceipt(), s) },
  { id: 'slip', name: 'Repair slip', build: s => buildRepairSlipHtml(sampleSlip(), s) },
  { id: 'label', name: 'Phone label', build: s => buildRepairLabelHtml(sampleSlip(), s) },
];

const TEXT_SIZES = { small: 'Small', normal: 'Normal', large: 'Large' };
const PAPER_WIDTHS = { '58': '58 mm roll', '80': '80 mm roll' };
const LABEL_SIZE_NAMES = Object.fromEntries(Object.entries(LABEL_SIZES).map(([size, { name }]) => [size, name]));

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function TextField({ label, hint, value, rows, onChange }: { label: string; hint?: string; value: string; rows?: number; onChange: (value: string) => void }) {
  return (
    <Field label={label} hint={hint}>
      {id => rows
        ? <Textarea id={id} rows={rows} value={value} onChange={e => onChange(e.target.value)} />
        : <Input id={id} value={value} onChange={e => onChange(e.target.value)} />}
    </Field>
  );
}

function ChoiceField<T extends string>({ label, value, choices, onChange }: { label: string; value: T; choices: Record<string, string>; onChange: (value: T) => void }) {
  return (
    <Field label={label}>
      {id => (
        <Select value={value} onValueChange={next => onChange(next as T)}>
          <SelectTrigger id={id}><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(choices).map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
        </Select>
      )}
    </Field>
  );
}

function ShowField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <Label htmlFor={id} className="font-normal">{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Group({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function TemplateEditor({ settings }: { settings: PrintSettings }) {
  const { toast } = useToast();
  const [saved, setSaved] = useState(settings);
  const [draft, setDraft] = useState(settings);
  const [paperId, setPaperId] = useState<Paper>('invoice');
  const [saving, setSaving] = useState(false);
  const dirty = !same(saved, draft);
  useUnsavedChanges(dirty);

  const paper = PAPERS.find(p => p.id === paperId)!;
  const shown = useDeferredValue(draft);
  const html = useMemo(() => paper.build(shown), [paper, shown]);

  const set = <S extends PrintSection>(section: S) => <K extends keyof PrintSettings[S]>(key: K) => (value: PrintSettings[S][K]) =>
    setDraft(current => ({ ...current, [section]: { ...current[section], [key]: value } }));
  const setShop = set('shop');
  const setInvoice = set('invoice');
  const setReceipt = set('receipt');
  const setSlip = set('slip');
  const setLabel = set('label');
  const { shop, invoice, receipt, slip, label } = draft;

  const save = async () => {
    const checked = printSettingsSchema.safeParse(draft);
    if (!checked.success) {
      toast({ title: "Can't save yet", description: checked.error.issues[0].message, variant: 'destructive' });
      return;
    }
    const ok = await confirmChange({
      title: 'Save the print templates?',
      description: 'Every invoice, receipt, slip and label printed from now on will use them, also when you print an old one again.',
      action: 'Save',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const result = await savePrintSettings(checked.data);
      if (!result.success) throw new Error(result.error);
      setSaved(checked.data);
      setDraft(checked.data);
      toast({ title: 'Print templates saved' });
    } catch (error) {
      toast({ title: 'Not saved', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const testPrint = () => {
    if (!openPrintWindow(paper.build, { settings: draft, width: paperId === 'invoice' ? 800 : 400 })) {
      toast({ title: 'The print window was blocked', description: 'Allow pop-ups for this site, then print again.', variant: 'destructive' });
    }
  };

  const actions = (
    <>
      {dirty && <Button variant="ghost" disabled={saving} onClick={() => setDraft(saved)}>Undo changes</Button>}
      <Button disabled={!dirty || saving} onClick={save}><Save className="mr-2 h-4 w-4" />{saving ? 'Saving…' : 'Save'}</Button>
    </>
  );

  const size = LABEL_SIZES[shown.label.size];
  const page = paperId === 'invoice' ? { width: 816, height: 1056 }
    : paperId === 'label' ? { width: size.width * 96, height: size.height * 96, maxScale: 1.6 }
    : { width: shown[paperId].paper === '58' ? 219 : 302, height: 200, maxScale: 1.25 };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Print Templates"
        description="Change what is printed on invoices, receipts, slips and labels"
        icon={Printer}
        actions={actions}
      />

      <Tabs value={paperId} onValueChange={value => setPaperId(value as Paper)}>
        <TabsList className="grid h-auto w-full grid-cols-2 sm:inline-flex sm:w-auto">
          {PAPERS.map(p => <TabsTrigger key={p.id} value={p.id}>{p.name}</TabsTrigger>)}
        </TabsList>
      </Tabs>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          <Group title={paper.name}>
            {paperId === 'invoice' && (
              <>
                <TextField label="Title" value={invoice.title} onChange={setInvoice('title')} />
                <div className="grid grid-cols-2 gap-4">
                  <ChoiceField label="Text size" value={invoice.textSize} choices={TEXT_SIZES} onChange={setInvoice('textSize')} />
                  <Field label="Color">{id => <Input id={id} type="color" className="cursor-pointer p-1" value={invoice.color} onChange={e => setInvoice('color')(e.target.value)} />}</Field>
                </div>
                <TextField label="Total row" value={invoice.totalLabel} onChange={setInvoice('totalLabel')} />
                <div className="grid grid-cols-2 gap-4">
                  <TextField label="Paid row" value={invoice.paidLabel} onChange={setInvoice('paidLabel')} />
                  <TextField label="Balance row" value={invoice.balanceLabel} onChange={setInvoice('balanceLabel')} />
                </div>
                <TextField label="Note under the items" hint="For example your return or warranty policy. Leave empty for none." rows={3} value={invoice.note} onChange={setInvoice('note')} />
                <TextField label="Message at the bottom" hint="{shop} prints your shop name." rows={2} value={invoice.footer} onChange={setInvoice('footer')} />
                <div>
                  <ShowField label="Show the Invoice Details box" checked={invoice.showSummaryBox} onChange={setInvoice('showSummaryBox')} />
                  <ShowField label="Show the long invoice ID" checked={invoice.showInvoiceId} onChange={setInvoice('showInvoiceId')} />
                  <ShowField label="Show payment history" checked={invoice.showPayments} onChange={setInvoice('showPayments')} />
                  <ShowField label="Show the date it was printed" checked={invoice.showPrintDate} onChange={setInvoice('showPrintDate')} />
                </div>
              </>
            )}
            {paperId === 'receipt' && (
              <>
                <TextField label="Title" value={receipt.title} onChange={setReceipt('title')} />
                <div className="grid grid-cols-2 gap-4">
                  <ChoiceField label="Paper" value={receipt.paper} choices={PAPER_WIDTHS} onChange={setReceipt('paper')} />
                  <ChoiceField label="Text size" value={receipt.textSize} choices={TEXT_SIZES} onChange={setReceipt('textSize')} />
                </div>
                <TextField label="Warranty" hint="Leave empty for none." rows={3} value={receipt.warranty} onChange={setReceipt('warranty')} />
                <TextField label="Message at the bottom" hint="{shop} prints your shop name." rows={3} value={receipt.footer} onChange={setReceipt('footer')} />
                <div>
                  <ShowField label="Show the problem" checked={receipt.showProblem} onChange={setReceipt('showProblem')} />
                  <ShowField label="Show parts and their prices" checked={receipt.showParts} onChange={setReceipt('showParts')} />
                </div>
              </>
            )}
            {paperId === 'slip' && (
              <>
                <TextField label="Title" hint="{shop} prints your shop name." value={slip.title} onChange={setSlip('title')} />
                <div className="grid grid-cols-2 gap-4">
                  <ChoiceField label="Paper" value={slip.paper} choices={PAPER_WIDTHS} onChange={setSlip('paper')} />
                  <ChoiceField label="Text size" value={slip.textSize} choices={TEXT_SIZES} onChange={setSlip('textSize')} />
                </div>
                <TextField label="Message at the bottom" rows={3} value={slip.footer} onChange={setSlip('footer')} />
                <div>
                  <ShowField label="Show shop address and phone" checked={slip.showShopInfo} onChange={setSlip('showShopInfo')} />
                  <ShowField label="Show IMEI" checked={slip.showImei} onChange={setSlip('showImei')} />
                  <ShowField label="Show condition" checked={slip.showCondition} onChange={setSlip('showCondition')} />
                  <ShowField label="Show price and deposit" checked={slip.showPrice} onChange={setSlip('showPrice')} />
                </div>
              </>
            )}
            {paperId === 'label' && (
              <>
                <ChoiceField label="Label size" value={label.size} choices={LABEL_SIZE_NAMES} onChange={setLabel('size')} />
                <div>
                  <ShowField label="Show shop name" checked={label.showShopName} onChange={setLabel('showShopName')} />
                  <ShowField label="Show date" checked={label.showDate} onChange={setLabel('showDate')} />
                  <ShowField label="Show customer phone" checked={label.showPhone} onChange={setLabel('showPhone')} />
                  <ShowField label="Show problem" checked={label.showProblem} onChange={setLabel('showProblem')} />
                </div>
              </>
            )}
            <Button type="button" variant="ghost" size="sm" className="-ml-3 text-muted-foreground" disabled={same(draft[paperId], DEFAULT_PRINT_SETTINGS[paperId])}
              onClick={() => setDraft(current => ({ ...current, [paperId]: DEFAULT_PRINT_SETTINGS[paperId] }))}>
              <RotateCcw className="mr-2 h-4 w-4" />Back to the original {paper.name.toLowerCase()}
            </Button>
          </Group>

          <Group title="Shop details" description="Shared by all your papers. Empty lines are not printed.">
            <LogoField value={shop.logo} onChange={setShop('logo')} />
            <TextField label="Shop name" value={shop.name} onChange={setShop('name')} />
            <TextField label="What you do" value={shop.tagline} onChange={setShop('tagline')} />
            <TextField label="Address" rows={2} value={shop.address} onChange={setShop('address')} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Phone" value={shop.phone} onChange={setShop('phone')} />
              <TextField label="Email" value={shop.email} onChange={setShop('email')} />
            </div>
            <TextField label="Website" value={shop.website} onChange={setShop('website')} />
          </Group>
          <div className="flex justify-end gap-2">{actions}</div>
        </fieldset>

        <div className="min-w-0 space-y-3 rounded-xl border bg-muted/50 p-4 lg:sticky lg:top-0">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Preview with a made-up customer</p>
            <Button type="button" variant="outline" size="sm" onClick={testPrint}><Printer className="mr-2 h-4 w-4" />Test print</Button>
          </div>
          <div className="max-h-[calc(100vh-10rem)] overflow-y-auto p-1">
            <PaperPreview key={paperId} html={html} {...page} />
          </div>
        </div>
      </div>
    </div>
  );
}
