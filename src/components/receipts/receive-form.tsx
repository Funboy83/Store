'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { Plus, Trash2, X, Loader2, ScanBarcode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AddableCombobox } from '@/components/inventory/addable-combobox';
import { CatalogForm } from '@/components/catalog/catalog-form';
import { useToast } from '@/hooks/use-toast';
import { getGradeOptions, addGradeOption, getConditionOptions, addConditionOption } from '@/lib/actions/options';
import { checkImeisInStock, createPhoneReceipt } from '@/lib/actions/phone-receipts';
import { normalizeImei, isValidImeiOrSerial } from '@/lib/imei';
import { catalogDisplayName, MAX_PHONES_PER_RECEIPT, findCatalogByCode, looksLikeUpc, normalizeUpc } from '@/lib/catalog-utils';
import type { CatalogProduct, Supplier } from '@/lib/types';

type Line = {
  key: string;
  catalogId: string;
  unitCost: string;
  price: string;
  grade: string;
  condition: string;
  battery: string;
  imeis: string[];
  scan: string;
};

const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

const newLine = (product?: CatalogProduct): Line => ({
  key: `${Date.now()}-${Math.random()}`,
  catalogId: product?.id ?? '',
  unitCost: product?.cost !== undefined ? String(product.cost) : '',
  price: product ? String(product.price ?? '') : '',
  grade: '',
  condition: 'New',
  battery: '100',
  imeis: [],
  scan: '',
});

export function ReceiveForm({ catalog, suppliers }: { catalog: CatalogProduct[]; suppliers: Supplier[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [isSaving, startSaving] = useTransition();

  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  // Fixed key for the first line so the server and the browser render the same HTML
  const [lines, setLines] = useState<Line[]>(() => [{ ...newLine(), key: 'line-0' }]);
  const [inStock, setInStock] = useState<Set<string>>(new Set());
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [boxScan, setBoxScan] = useState('');
  const [newProductUpc, setNewProductUpc] = useState<string | null>(null);
  const [pendingProductId, setPendingProductId] = useState<string | null>(null);
  const [focusLineKey, setFocusLineKey] = useState<string | null>(null);
  const imeiInputs = useRef(new Map<string, HTMLTextAreaElement>());

  const activeCatalog = useMemo(() => catalog.filter(p => p.active), [catalog]);
  const catalogById = useMemo(() => new Map(catalog.map(p => [p.id, p])), [catalog]);
  const productOptions = useMemo(
    () => activeCatalog.map(p => ({ value: p.id, label: `${catalogDisplayName(p)}${p.partNumber ? ` · ${p.partNumber}` : ''} (in stock: ${p.inStock || 0})` })),
    [activeCatalog]
  );

  const allImeis = lines.flatMap(l => l.imeis);
  const imeiCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allImeis.forEach(i => counts.set(i, (counts.get(i) || 0) + 1));
    return counts;
  }, [allImeis]);

  const totalQuantity = allImeis.length;
  const totalCost = lines.reduce((sum, l) => sum + (parseFloat(l.unitCost) || 0) * l.imeis.length, 0);

  const updateLine = (key: string, patch: Partial<Line>) =>
    setLines(prev => prev.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const selectProduct = (key: string, catalogId: string) => {
    const product = catalogById.get(catalogId);
    updateLine(key, {
      catalogId,
      price: product ? String(product.price ?? '') : '',
      unitCost: product?.cost !== undefined ? String(product.cost) : '',
    });
  };

  /** Puts a catalog product on a line (reusing its line or an empty one) and moves the cursor to its IMEI box. */
  const pickProduct = (product: CatalogProduct) => {
    let targetKey = lines.find(l => l.catalogId === product.id)?.key;
    if (!targetKey) {
      const empty = lines.find(l => !l.catalogId);
      if (empty) {
        targetKey = empty.key;
        selectProduct(empty.key, product.id);
      } else {
        const line = newLine(product);
        targetKey = line.key;
        setLines(prev => [...prev, line]);
      }
    }
    setFocusLineKey(targetKey);
    if (!product.active) {
      toast({ title: 'Hidden product', description: `${catalogDisplayName(product)} is hidden in the catalog, but was picked anyway.` });
    }
  };

  /** A box barcode (UPC) or part number was scanned. Returns true if it was handled. */
  const handleProductCode = (code: string): boolean => {
    const product = findCatalogByCode(catalog, code);
    if (product) {
      pickProduct(product);
      return true;
    }
    if (looksLikeUpc(code)) {
      setNewProductUpc(normalizeUpc(code));
      return true;
    }
    return false;
  };

  const handleBoxScan = () => {
    const code = boxScan.trim();
    if (!code) return;
    if (!handleProductCode(code)) {
      toast({ title: 'Not in catalog', description: `No catalog product has UPC or part number ${code}.`, variant: 'destructive' });
    }
    setBoxScan('');
  };

  // Move the cursor to the IMEI box of the line that just got a product.
  useEffect(() => {
    if (!focusLineKey) return;
    const el = imeiInputs.current.get(focusLineKey);
    if (el && !el.disabled) {
      el.focus();
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFocusLineKey(null);
    }
  }, [focusLineKey, lines]);

  // After creating a product from an unknown UPC, pick it as soon as the refreshed catalog has it.
  useEffect(() => {
    if (!pendingProductId) return;
    const product = catalogById.get(pendingProductId);
    if (product) {
      setPendingProductId(null);
      pickProduct(product);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingProductId, catalogById]);

  const addImeis = async (key: string, text: string) => {
    // A box UPC or part number scanned into the IMEI box switches product instead of becoming an IMEI.
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    const productTokens = tokens.filter(t => findCatalogByCode(catalog, t) || looksLikeUpc(t));
    if (productTokens.length) {
      setLines(prev => prev.map(l => (l.key === key ? { ...l, scan: '' } : l)));
      const current = lines.find(l => l.key === key)?.catalogId;
      const last = productTokens[productTokens.length - 1];
      if (findCatalogByCode(catalog, last)?.id !== current) handleProductCode(last);
    }
    const codes = tokens.filter(t => !productTokens.includes(t)).map(normalizeImei).filter(Boolean);
    if (codes.length === 0) return;
    const invalid = codes.filter(c => !isValidImeiOrSerial(c));
    const valid = codes.filter(c => isValidImeiOrSerial(c));
    if (invalid.length) {
      toast({ title: 'Not a valid IMEI/serial', description: invalid.join(', '), variant: 'destructive' });
    }
    setLines(prev => prev.map(l => (l.key === key ? { ...l, imeis: [...l.imeis, ...valid], scan: '' } : l)));
    if (valid.length) {
      const found = await checkImeisInStock(valid);
      if (found.length) {
        setInStock(prev => new Set([...prev, ...found]));
        toast({ title: 'Already in stock', description: found.join(', '), variant: 'destructive' });
      }
    }
  };

  const removeImei = (key: string, index: number) =>
    setLines(prev => prev.map(l => (l.key === key ? { ...l, imeis: l.imeis.filter((_, i) => i !== index) } : l)));

  const problems: string[] = [];
  if (!supplierId) problems.push('Pick a supplier.');
  if (lines.some(l => !l.catalogId)) problems.push('Pick a product on every line.');
  if (lines.some(l => l.catalogId && l.imeis.length === 0)) problems.push('Scan at least one IMEI/serial on every line.');
  if ([...imeiCounts.values()].some(n => n > 1)) problems.push('Remove IMEIs entered more than once (red).');
  if (allImeis.some(i => inStock.has(i))) problems.push('Remove IMEIs that are already in stock (red).');
  if (totalQuantity > MAX_PHONES_PER_RECEIPT) problems.push(`A receipt can hold up to ${MAX_PHONES_PER_RECEIPT} phones.`);

  const handleSave = () => {
    setServerErrors([]);
    startSaving(async () => {
      const supplier = suppliers.find(s => s.id === supplierId);
      const result = await createPhoneReceipt({
        supplierId,
        supplierName: supplier?.name,
        date,
        reference,
        notes,
        lines: lines.map(l => ({
          catalogId: l.catalogId,
          imeis: l.imeis,
          unitCost: parseFloat(l.unitCost) || 0,
          price: parseFloat(l.price) || 0,
          grade: l.grade,
          condition: l.condition,
          battery: parseInt(l.battery, 10),
        })),
      });
      if (result.success) {
        toast({ title: `Receipt ${result.receiptNumber} saved`, description: `${totalQuantity} phone(s) added to stock.` });
        router.push(`/dashboard/inventory/receipts/${result.receiptId}`);
      } else {
        setServerErrors(result.imeiErrors || []);
        toast({ title: 'Could not save receipt', description: result.error, variant: 'destructive' });
      }
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Receipt details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>Supplier</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger><SelectValue placeholder={suppliers.length ? 'Select supplier' : 'No suppliers yet'} /></SelectTrigger>
                <SelectContent>
                  {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {suppliers.length === 0 && (
                <p className="text-xs text-muted-foreground">Add one under <Link href="/dashboard/suppliers" className="underline">Suppliers</Link>.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="date">Date</Label>
              <Input id="date" type="date" value={date} onChange={e => setDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reference">Supplier invoice # (optional)</Label>
              <Input id="reference" value={reference} onChange={e => setReference(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><ScanBarcode className="h-4 w-4" /> Scan box</CardTitle>
            <CardDescription>
              Scan the UPC (or type the part number, e.g. MG1D4LL/A) to pick the catalog product, then scan each IMEI.
              Scanning the next box&apos;s UPC in the IMEI box switches product.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Input
              value={boxScan}
              onChange={e => setBoxScan(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleBoxScan();
                }
              }}
              placeholder="Scan UPC or part number, then Enter"
              aria-label="Scan box UPC or part number"
              autoFocus
            />
          </CardContent>
        </Card>

        {lines.map((line, index) => {
          const product = catalogById.get(line.catalogId);
          return (
            <Card key={line.key}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Product {index + 1}</CardTitle>
                  <CardDescription>
                    {product ? `${line.imeis.length} phone(s)` : 'Pick a phone model from the catalog.'}
                  </CardDescription>
                </div>
                {lines.length > 1 && (
                  <Button variant="ghost" size="icon" onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))} aria-label="Remove product">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Catalog product</Label>
                  <Combobox
                    options={productOptions}
                    value={line.catalogId}
                    onChange={v => selectProduct(line.key, v)}
                    placeholder="Select product..."
                    searchPlaceholder="Search catalog..."
                    emptyPlaceholder="Not in catalog. Add it first."
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-5">
                  <div className="space-y-2">
                    <Label>Cost each</Label>
                    <Input type="number" step="0.01" min="0" value={line.unitCost} onChange={e => updateLine(line.key, { unitCost: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Sale price</Label>
                    <Input type="number" step="0.01" min="0" value={line.price} onChange={e => updateLine(line.key, { price: e.target.value })} />
                  </div>
                  <AddableCombobox formControlName={`grade-${line.key}`} label="Grade" fetchOptions={getGradeOptions} addOption={addGradeOption} defaultValue={line.grade} onChange={v => updateLine(line.key, { grade: v })} />
                  <AddableCombobox formControlName={`condition-${line.key}`} label="Condition" fetchOptions={getConditionOptions} addOption={addConditionOption} defaultValue={line.condition} onChange={v => updateLine(line.key, { condition: v })} />
                  <div className="space-y-2">
                    <Label>Battery %</Label>
                    <Input type="number" min="0" max="100" value={line.battery} onChange={e => updateLine(line.key, { battery: e.target.value })} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>IMEI / serial numbers</Label>
                  <Textarea
                    rows={2}
                    ref={el => {
                      if (el) imeiInputs.current.set(line.key, el);
                      else imeiInputs.current.delete(line.key);
                    }}
                    value={line.scan}
                    disabled={!line.catalogId}
                    placeholder={line.catalogId ? 'Scan or type an IMEI/serial and press Enter. You can also paste a list.' : 'Pick a product first'}
                    onChange={e => updateLine(line.key, { scan: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addImeis(line.key, line.scan);
                      }
                    }}
                    onPaste={e => {
                      const text = e.clipboardData.getData('text');
                      if (/[\s,;]/.test(text.trim())) {
                        e.preventDefault();
                        addImeis(line.key, text);
                      }
                    }}
                  />
                  {line.imeis.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {line.imeis.map((imei, i) => {
                        const bad = (imeiCounts.get(imei) || 0) > 1 || inStock.has(imei);
                        return (
                          <Badge key={`${imei}-${i}`} variant={bad ? 'destructive' : 'secondary'} className="gap-1 font-mono">
                            {imei}
                            <button type="button" onClick={() => removeImei(line.key, i)} aria-label={`Remove ${imei}`}>
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        );
                      })}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setLines(prev => [...prev, newLine()])}>
            <Plus className="mr-2 h-4 w-4" /> Add another product
          </Button>
          <Link href="/dashboard/catalog/new" target="_blank">
            <Button variant="ghost">New catalog product</Button>
          </Link>
        </div>
      </div>

      <Dialog open={newProductUpc !== null} onOpenChange={open => !open && setNewProductUpc(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto p-0">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle>UPC {newProductUpc} isn&apos;t in the catalog</DialogTitle>
            <DialogDescription>Add it now and it will be picked on this receipt. Next time, scanning this UPC picks it right away.</DialogDescription>
          </DialogHeader>
          {newProductUpc !== null && (
            <CatalogForm
              key={newProductUpc}
              initialUpc={newProductUpc}
              onCancel={() => setNewProductUpc(null)}
              onSaved={id => {
                setNewProductUpc(null);
                setPendingProductId(id);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <div className="space-y-4">
        <Card className="lg:sticky lg:top-4">
          <CardHeader><CardTitle>Summary</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between"><span>Phones</span><span className="font-medium">{totalQuantity}</span></div>
            <div className="flex justify-between text-lg font-bold"><span>Total cost</span><span>{money(totalCost)}</span></div>
            <div className="space-y-2">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
            </div>
            {problems.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                {problems.map(p => <li key={p}>{p}</li>)}
              </ul>
            )}
            {serverErrors.length > 0 && (
              <Alert variant="destructive">
                <AlertTitle>Fix these IMEIs</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-5">{serverErrors.map(e => <li key={e}>{e}</li>)}</ul>
                </AlertDescription>
              </Alert>
            )}
            <Button className="w-full" disabled={isSaving || problems.length > 0} onClick={handleSave}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save receipt and add to stock
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
