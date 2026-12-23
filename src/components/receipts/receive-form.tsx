'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { Plus, Trash2, X, Loader2, ScanBarcode, ChevronDown, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes';
import { SupplierPicker } from '@/components/shared/party-pickers';
import { QuickPicker, type QuickPickerItem } from '@/components/shared/quick-picker';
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

type NewProductDraft = { key: string; upc?: string; model?: string; partNumber?: string; fromScan: boolean };

/** Works out whether typed text is a box UPC, a part number (MG1D4LL/A) or a model name. */
const draftFromText = (text: string): NewProductDraft => {
  const t = text.trim();
  const key = `${Date.now()}`;
  if (t && looksLikeUpc(t)) return { key, upc: normalizeUpc(t), fromScan: true };
  if (/^[A-Z0-9]{4,}\/[A-Z]$/i.test(t)) return { key, partNumber: t.toUpperCase(), fromScan: false };
  return { key, model: t || undefined, fromScan: false };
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

export function ReceiveForm({ catalog, suppliers: initialSuppliers }: { catalog: CatalogProduct[]; suppliers: Supplier[] }) {
  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers);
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
  /** Open "new phone model" pop-up: what to pre-fill, and which line gets the new model */
  const [newProduct, setNewProduct] = useState<NewProductDraft | null>(null);
  const [pendingLineKey, setPendingLineKey] = useState<string | null>(null);
  const [pendingProductId, setPendingProductId] = useState<string | null>(null);
  const [focusLineKey, setFocusLineKey] = useState<string | null>(null);
  /** Only one product line is open for editing at a time; the rest show as one-line summaries */
  const [openKey, setOpenKey] = useState<string | null>('line-0');
  const imeiInputs = useRef(new Map<string, HTMLTextAreaElement>());

  // Anything entered so far, compared with how the page opened
  const entered = JSON.stringify([supplierId, date, reference, notes, lines.map(({ key: _key, ...line }) => line)]);
  const [openedWith] = useState(entered);
  useUnsavedChanges(entered !== openedWith);

  const catalogById = useMemo(() => new Map(catalog.map(p => [p.id, p])), [catalog]);
  const usedIds = lines.map(l => l.catalogId).join(',');
  const productItems: QuickPickerItem[] = useMemo(
    () =>
      catalog
        // Hidden models stay pickable on a line that already has them (e.g. picked by scanning)
        .filter(p => p.active || usedIds.split(',').includes(p.id))
        .map(p => ({
          id: p.id,
          name: catalogDisplayName(p),
          extra: [p.partNumber, p.upc, p.carrier],
          subtitle: [p.partNumber, `in stock: ${p.inStock || 0}`].filter(Boolean).join(' · '),
        })),
    [catalog, usedIds]
  );

  /** Opens the "new phone model" pop-up, pre-filled from what was typed or scanned. */
  const openNewProduct = (typed: string, lineKey?: string) => {
    setNewProduct(draftFromText(typed));
    setPendingLineKey(lineKey ?? null);
  };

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
      openNewProduct(code);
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
    if (openKey !== focusLineKey) {
      setOpenKey(focusLineKey);
      return;
    }
    const el = imeiInputs.current.get(focusLineKey);
    if (el && !el.disabled) {
      el.focus();
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFocusLineKey(null);
    }
  }, [focusLineKey, lines, openKey]);

  // After creating a product from an unknown UPC, pick it as soon as the refreshed catalog has it.
  useEffect(() => {
    if (!pendingProductId) return;
    const product = catalogById.get(pendingProductId);
    if (product) {
      setPendingProductId(null);
      const lineKey = pendingLineKey;
      setPendingLineKey(null);
      if (lineKey && lines.some(l => l.key === lineKey)) {
        selectProduct(lineKey, product.id);
        setFocusLineKey(lineKey);
      } else {
        pickProduct(product);
      }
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
          <CardContent className="grid gap-4 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor="supplier">Supplier</Label>
              <SupplierPicker
                id="supplier"
                suppliers={suppliers}
                value={supplierId}
                onChange={setSupplierId}
                onCreated={s => setSuppliers(prev => [...prev, s])}
              />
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

        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold">Products ({lines.length})</h2>
            {lines.length > 1 && (
              <span className="text-xs text-muted-foreground">Click a row to edit it</span>
            )}
          </div>
        {lines.map((line, index) => {
          const product = catalogById.get(line.catalogId);
          const isOpen = openKey === line.key;
          const hasBad = line.imeis.some(i => (imeiCounts.get(i) || 0) > 1 || inStock.has(i));
          const lineCost = (parseFloat(line.unitCost) || 0) * line.imeis.length;
          const warn = !line.catalogId ? 'No model' : line.imeis.length === 0 ? 'No IMEI' : hasBad ? 'IMEI problem' : '';

          if (!isOpen) {
            return (
              <div
                key={line.key}
                role="button"
                tabIndex={0}
                onClick={() => setOpenKey(line.key)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setOpenKey(line.key);
                  }
                }}
                className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm shadow-sm transition-colors hover:bg-muted/50"
              >
                <span className="w-6 shrink-0 text-xs font-medium text-muted-foreground">#{index + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {product ? catalogDisplayName(product) : <span className="text-muted-foreground">Pick a phone model</span>}
                </span>
                {warn && (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-destructive">
                    <AlertCircle className="h-3.5 w-3.5" /> {warn}
                  </span>
                )}
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                  {[line.grade, line.condition].filter(Boolean).join(' · ')}
                </span>
                <Badge variant="secondary" className="shrink-0 tabular-nums">{line.imeis.length} pcs</Badge>
                <span className="w-20 shrink-0 text-right tabular-nums">{money(lineCost)}</span>
                {lines.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={e => {
                      e.stopPropagation();
                      setLines(prev => prev.filter(l => l.key !== line.key));
                    }}
                    aria-label={`Remove product ${index + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            );
          }

          return (
            <div key={line.key} className="space-y-3 rounded-lg border-2 border-primary/40 bg-card p-3 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-xs font-medium text-muted-foreground">#{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <QuickPicker
                    id={`product-${line.key}`}
                    items={productItems}
                    value={line.catalogId}
                    onChange={v => selectProduct(line.key, v)}
                    noun="phone model"
                    placeholder="Search phone model..."
                    searchPlaceholder="Type model, part number or UPC"
                    onAddNew={typed => openNewProduct(typed, line.key)}
                  />
                </div>
                {lines.length > 1 && (
                  <>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setOpenKey(null)} aria-label="Collapse">
                      <ChevronDown className="h-4 w-4 rotate-180" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))} aria-label="Remove product">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 [&_label]:text-xs [&_label]:text-muted-foreground">
                <div className="space-y-1">
                  <Label>Cost each</Label>
                  <Input className="h-9" type="number" step="0.01" min="0" value={line.unitCost} onChange={e => updateLine(line.key, { unitCost: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Sale price</Label>
                  <Input className="h-9" type="number" step="0.01" min="0" value={line.price} onChange={e => updateLine(line.key, { price: e.target.value })} />
                </div>
                <div className="[&>div]:space-y-1"><AddableCombobox formControlName={`grade-${line.key}`} label="Grade" fetchOptions={getGradeOptions} addOption={addGradeOption} defaultValue={line.grade} onChange={v => updateLine(line.key, { grade: v })} /></div>
                <div className="[&>div]:space-y-1"><AddableCombobox formControlName={`condition-${line.key}`} label="Condition" fetchOptions={getConditionOptions} addOption={addConditionOption} defaultValue={line.condition} onChange={v => updateLine(line.key, { condition: v })} /></div>
                <div className="space-y-1">
                  <Label>Battery %</Label>
                  <Input className="h-9" type="number" min="0" max="100" value={line.battery} onChange={e => updateLine(line.key, { battery: e.target.value })} />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs text-muted-foreground">IMEI / serial numbers</Label>
                  <span className="text-xs tabular-nums text-muted-foreground">{line.imeis.length} pcs · {money(lineCost)}</span>
                </div>
                  <Textarea
                    rows={1}
                    className="min-h-9 resize-none py-2 font-mono text-sm"
                    ref={el => {
                      if (el) imeiInputs.current.set(line.key, el);
                      else imeiInputs.current.delete(line.key);
                    }}
                    value={line.scan}
                    disabled={!line.catalogId}
                    placeholder={line.catalogId ? 'Scan IMEI / serial, Enter. Paste a list works too.' : 'Pick a product first'}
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
                    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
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
            </div>
          );
        })}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              const line = newLine();
              setLines(prev => [...prev, line]);
              setOpenKey(line.key);
            }}
          >
            <Plus className="mr-2 h-4 w-4" /> Add another product
          </Button>
          <Button variant="ghost" onClick={() => openNewProduct('')}>
            <Plus className="mr-2 h-4 w-4" /> New phone model
          </Button>
        </div>
      </div>

      <Dialog open={newProduct !== null} onOpenChange={open => !open && setNewProduct(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto p-0" confirmClose="typing">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle>{newProduct?.fromScan ? `UPC ${newProduct.upc} isn't in the catalog` : 'New phone model'}</DialogTitle>
            <DialogDescription>
              Add it now and it will be picked on this receipt.{newProduct?.upc ? ' Next time, scanning this UPC picks it right away.' : ''}
            </DialogDescription>
          </DialogHeader>
          {newProduct !== null && (
            <CatalogForm
              key={newProduct.key}
              initialUpc={newProduct.upc}
              initialModel={newProduct.model}
              initialPartNumber={newProduct.partNumber}
              onCancel={() => setNewProduct(null)}
              onSaved={id => {
                setNewProduct(null);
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
