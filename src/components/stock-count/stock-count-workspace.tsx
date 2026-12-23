'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes';
import { normalizeImei } from '@/lib/imei';
import { getImeiStatuses, saveStockCount } from '@/lib/actions/stock-counts';
import type { Product } from '@/lib/types';

const ALL = '__all__';

export function StockCountWorkspace({ inStock }: { inStock: Product[] }) {
  const { toast } = useToast();
  const [scope, setScope] = useState(ALL);
  const [scan, setScan] = useState('');
  const [scanned, setScanned] = useState<string[]>([]);
  const [extraStatus, setExtraStatus] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [isSaving, startSaving] = useTransition();
  useUnsavedChanges(scanned.length > 0);

  const brands = useMemo(() => [...new Set(inStock.map(p => p.brand).filter(Boolean))].sort(), [inStock]);
  const expected = useMemo(() => (scope === ALL ? inStock : inStock.filter(p => p.brand === scope)), [inStock, scope]);
  const expectedByImei = useMemo(() => new Map(expected.map(p => [normalizeImei(p.imei), p])), [expected]);

  const scannedSet = useMemo(() => new Set(scanned), [scanned]);
  const matched = scanned.filter(i => expectedByImei.has(i));
  const extra = scanned.filter(i => !expectedByImei.has(i));
  const missing = expected.filter(p => !scannedSet.has(normalizeImei(p.imei)));

  const addCodes = async (text: string) => {
    const codes = text.split(/[\s,;]+/).map(normalizeImei).filter(Boolean);
    if (!codes.length) return;
    const fresh = codes.filter(c => !scannedSet.has(c));
    const repeats = codes.length - fresh.length;
    setScanned(prev => [...new Set([...prev, ...fresh])]);
    setScan('');
    if (repeats) toast({ title: 'Already scanned', description: `${repeats} code(s) were already scanned.` });
    const unknown = fresh.filter(c => !expectedByImei.has(c));
    if (unknown.length) {
      const statuses = await getImeiStatuses(unknown);
      setExtraStatus(prev => ({ ...prev, ...statuses }));
    }
  };

  const reset = () => { setScanned([]); setExtraStatus({}); };

  const handleSave = () => {
    startSaving(async () => {
      const result = await saveStockCount({
        scope: scope === ALL ? 'All phones' : scope,
        expected: expected.length,
        matched,
        missing: missing.map(p => normalizeImei(p.imei)),
        extra,
        notes,
      });
      if (result.success) {
        toast({ title: 'Stock count saved', description: `${matched.length} matched, ${missing.length} missing, ${extra.length} extra.` });
        reset();
        setNotes('');
      } else {
        toast({ title: 'Error', description: result.error, variant: 'destructive' });
      }
    });
  };

  const lookupLink = (imei: string) => (
    <Link href={`/dashboard/inventory/lookup?imei=${encodeURIComponent(imei)}`} className="font-mono underline" target="_blank">{imei}</Link>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Scan phones on hand</CardTitle>
            <CardDescription>Scan every phone in the store. The app compares them with what should be in stock.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-2">
                <Label>Count</Label>
                <Select value={scope} onValueChange={v => { setScope(v); }}>
                  <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All phones</SelectItem>
                    {brands.map(b => <SelectItem key={b} value={b}>{b} only</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 space-y-2 min-w-[240px]">
                <Label htmlFor="scan">IMEI / serial</Label>
                <Input
                  id="scan"
                  autoFocus
                  value={scan}
                  placeholder="Scan and press Enter, or paste a list"
                  onChange={e => setScan(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCodes(scan); } }}
                  onPaste={e => {
                    const text = e.clipboardData.getData('text');
                    if (/[\s,;]/.test(text.trim())) { e.preventDefault(); addCodes(text); }
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Missing ({missing.length})</CardTitle>
            <CardDescription>Should be in stock but not scanned yet.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {missing.length === 0 ? <p className="text-muted-foreground">None.</p> : missing.map(p => (
              <div key={p.id} className="flex flex-wrap justify-between gap-2">
                {lookupLink(p.imei)}
                <span className="text-muted-foreground">{[p.brand, p.model, p.storage, p.color].filter(Boolean).join(' ')}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Extra ({extra.length})</CardTitle>
            <CardDescription>Scanned but not in stock in the app.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {extra.length === 0 ? <p className="text-muted-foreground">None.</p> : extra.map(imei => (
              <div key={imei} className="flex flex-wrap items-center justify-between gap-2">
                {lookupLink(imei)}
                <span className="flex items-center gap-2 text-muted-foreground">
                  {extraStatus[imei]
                    ? extraStatus[imei] === 'Available' ? `In stock (outside this count)` : `App says: ${extraStatus[imei]}`
                    : 'Not in the app'}
                  <button type="button" aria-label={`Remove ${imei}`} onClick={() => setScanned(prev => prev.filter(i => i !== imei))}><X className="h-3 w-3" /></button>
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Matched ({matched.length})</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {matched.length === 0 ? <p className="text-sm text-muted-foreground">Nothing scanned yet.</p> : matched.map(imei => (
              <Badge key={imei} variant="secondary" className="gap-1 font-mono">
                {imei}
                <button type="button" aria-label={`Remove ${imei}`} onClick={() => setScanned(prev => prev.filter(i => i !== imei))}><X className="h-3 w-3" /></button>
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit lg:sticky lg:top-4">
        <CardHeader><CardTitle>Result</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between"><span>Should be in stock</span><span className="font-medium">{expected.length}</span></div>
          <div className="flex justify-between"><span>Matched</span><span className="font-medium text-green-600">{matched.length}</span></div>
          <div className="flex justify-between"><span>Missing</span><span className="font-medium text-destructive">{missing.length}</span></div>
          <div className="flex justify-between"><span>Extra</span><span className="font-medium">{extra.length}</span></div>
          <div className="space-y-2">
            <Label htmlFor="count-notes">Notes</Label>
            <Textarea id="count-notes" rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
          <Button className="w-full" disabled={isSaving || scanned.length === 0} onClick={handleSave}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save stock count
          </Button>
          <Button variant="ghost" className="w-full" disabled={scanned.length === 0} onClick={reset}>Start over</Button>
          <p className="text-xs text-muted-foreground">Saving keeps a record of this count. It does not change stock.</p>
        </CardContent>
      </Card>
    </div>
  );
}
