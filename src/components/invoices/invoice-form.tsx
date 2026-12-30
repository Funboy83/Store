

"use client"

import { confirmChange } from '@/components/shared/confirm-change';
import React, { useState, useMemo, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, CalendarIcon, Loader2, Eye, Smartphone, Trash2 } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, parseISO } from 'date-fns';
import { InventoryPicker } from './inventory-picker';
import { ImeiPicker } from './imei-picker';
import { MoneyInput } from './money-input';
import { PhoneLine, type PhoneGroup, type ScanResult } from './phone-line';
import { SaleSearch, type SaleModel } from './sale-search';
import { ServicePicker } from './service-picker';
import { Product, Customer, InvoiceItem, InvoiceDetail, Invoice, Service } from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { getLatestInvoiceNumber, sendInvoice, updateInvoice } from '@/lib/actions/invoice';
import { useUnsavedChanges } from '@/components/shared/unsaved-changes';
import { CustomerPicker } from '@/components/shared/party-pickers';
import { Checkbox } from '../ui/checkbox';
import { InvoicePreview } from './preview';
import { imeiFromInvoiceItem, normalizeImei, splitCodes } from '@/lib/imei';
import { todayIso } from '@/lib/warranty-utils';
import { catalogDisplayName, findCatalogByCode } from '@/lib/catalog-utils';
import {
  MAX_PHONES_PER_INVOICE,
  invoiceItemFromProduct,
  isSerializedItem,
  normalizeInvoiceItem,
  phoneModel,
  stockIdOf,
} from '@/lib/sale-lines';
import type { CatalogProduct } from '@/lib/types';

interface InvoiceFormProps {
  invoice?: InvoiceDetail;
  inventory: Product[];
  customers: Customer[];
  /** Phone catalog, so scanning a box UPC or part number can find the phone. */
  catalog?: CatalogProduct[];
}

const WALK_IN_CUSTOMER_ID = 'Aj0l1O2kJcvlF3J0uVMX';

export function InvoiceForm({ invoice, inventory, customers: initialCustomers, catalog = [] }: InvoiceFormProps) {
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const router = useRouter();
  const { toast } = useToast();
  const [isSaving, startSavingTransition] = useTransition();

  const isEditMode = !!invoice;
  
  const [initialInvoice] = useState(invoice);

  const [showPreview, setShowPreview] = useState(false);
  const [items, setItems] = useState<InvoiceItem[]>(() => (invoice?.items || []).map(normalizeInvoiceItem));
  
  const [isWalkIn, setIsWalkIn] = useState(invoice?.customer.id === WALK_IN_CUSTOMER_ID);
  const [walkInCustomerName, setWalkInCustomerName] = useState(
    invoice?.customer.id === WALK_IN_CUSTOMER_ID ? invoice.customer.name.replace('Walk-In - ', '') : ''
  );
  
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | undefined>(() => {
    if (isEditMode) return invoice.customer;
    return undefined; // picked on purpose, so a sale can't land on the wrong customer
  });
  
  const [dueDate, setDueDate] = useState<Date | undefined>(invoice?.dueDate ? parseISO(invoice.dueDate) : new Date());
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState<string>(invoice?.invoiceNumber || '...');

  const calculateInitialPercentage = (value: number, subtotal: number) => {
    if (subtotal === 0) return 0;
    return parseFloat(((value / subtotal) * 100).toFixed(2));
  }

  const [taxRate, setTaxRate] = useState(invoice ? calculateInitialPercentage(invoice.tax, invoice.subtotal) : 0);
  const [discount, setDiscount] = useState(invoice ? calculateInitialPercentage(invoice.discount || 0, invoice.subtotal) : 0);
  const [notes, setNotes] = useState(invoice?.summary || '');

  const [isCashPayment, setIsCashPayment] = useState(false);
  const [isCardPayment, setIsCardPayment] = useState(false);
  const [cashAmount, setCashAmount] = useState(0);
  const [cardAmount, setCardAmount] = useState(0);
  
  // Anything entered so far, compared with how the page opened
  const entered = JSON.stringify([
    items, isWalkIn, walkInCustomerName, isWalkIn ? '' : selectedCustomer?.id, dueDate?.getTime(), taxRate, discount, notes, isCashPayment, isCardPayment,
  ]);
  const [openedWith] = useState(entered);
  useUnsavedChanges(entered !== openedWith);

  useEffect(() => {
    if (!isEditMode) {
      async function fetchInvoiceNumber() {
        const nextNumber = await getLatestInvoiceNumber();
        setInvoiceNumber(nextNumber);
      }
      fetchInvoiceNumber();
    }
  }, [isEditMode]);

  const displayCustomers = useMemo(() => {
    const list = customers.filter(c => c.id !== WALK_IN_CUSTOMER_ID);
    // When editing, the invoice's customer may not be in the list (e.g. inactive); keep it pickable
    if (selectedCustomer && selectedCustomer.id !== WALK_IN_CUSTOMER_ID && !list.some(c => c.id === selectedCustomer.id)) {
      list.push(selectedCustomer);
    }
    return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customers]);

  useEffect(() => {
    if (isWalkIn) {
      const walkInCustomer = customers.find(c => c.id === WALK_IN_CUSTOMER_ID);
      setSelectedCustomer(walkInCustomer);
    } else {
      if (selectedCustomer?.id === WALK_IN_CUSTOMER_ID) {
        setSelectedCustomer(isEditMode && initialInvoice?.customer.id !== WALK_IN_CUSTOMER_ID ? initialInvoice?.customer : undefined);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWalkIn, customers, displayCustomers]);


  const handleSelectCustomer = (customerId: string) => {
    const found = displayCustomers.find(c => c.id === customerId) ?? customers.find(c => c.id === customerId);
    // A customer just added from the pop-up is already selected but may not be in this render's list yet
    setSelectedCustomer(prev => found ?? (prev?.id === customerId ? prev : undefined));
  };
  
  // Older invoices could have a quantity typed in for one IMEI; it now follows the IMEIs, which changes the total
  const correctedItems = useMemo(
    () => (invoice?.items || []).filter(i => isSerializedItem(i) && Number(i.quantity) !== 1),
    [invoice]
  );

  const catalogById = useMemo(() => new Map(catalog.map(p => [p.id, p])), [catalog]);
  const inventoryById = useMemo(() => new Map(inventory.map(p => [p.id, p])), [inventory]);

  // Phones that can still be sold: in stock (or taken off this same invoice) and not on it now.
  const sellableInventory = useMemo(() => {
    const onInvoice = new Set(items.map(item => item.id));
    const wasOnInvoice = new Set((initialInvoice?.items || []).filter(isSerializedItem).map(stockIdOf));
    return inventory.filter(p => (p.status === 'Available' || wasOnInvoice.has(p.id)) && !onInvoice.has(p.id));
  }, [inventory, items, initialInvoice]);

  const sellableModels = useMemo(() => {
    const models = new Map<string, SaleModel>();
    for (const unit of sellableInventory) {
      const { key, name } = phoneModel(unit, catalogById);
      let model = models.get(key);
      if (!model) models.set(key, (model = { key, name, codes: [], units: [] }));
      model.units.push(unit);
      const product = unit.catalogId ? catalogById.get(unit.catalogId) : undefined;
      for (const code of [product?.partNumber, product?.upc]) {
        if (code && !model.codes.includes(code)) model.codes.push(code);
      }
    }
    return models;
  }, [sellableInventory, catalogById]);

  // Phones on the invoice, one line per model; quantity is the number of IMEIs
  const phoneGroups = useMemo(() => {
    const groups = new Map<string, PhoneGroup>();
    for (const item of items) {
      if (!isSerializedItem(item)) continue;
      const { key, name } = itemModel(item, inventoryById, catalogById);
      const group = groups.get(key);
      if (group) group.items.push(item);
      else groups.set(key, { key, name, items: [item], available: sellableModels.get(key)?.units ?? [] });
    }
    return [...groups.values()];
  }, [items, inventoryById, catalogById, sellableModels]);
  const otherItems = items.filter(item => !isSerializedItem(item));
  const phoneCount = items.length - otherItems.length;

  // Price typed for a whole line, so phones added to that line later get it too
  const [linePrices, setLinePrices] = useState<Record<string, number>>({});
  const [pickerModel, setPickerModel] = useState<{ key: string; name: string } | null>(null);

  const addPhones = (products: Product[]): ScanResult => {
    const added = products.filter(p => !items.some(item => item.id === p.id));
    if (added.length === 0) return { ok: false, text: 'Already on this invoice.' };
    if (phoneCount + added.length > MAX_PHONES_PER_INVOICE) {
      return { ok: false, text: `An invoice can hold up to ${MAX_PHONES_PER_INVOICE} phones. Split this sale into two invoices.` };
    }
    setItems(prev => [
      ...prev,
      ...added.map(product => {
        const item = invoiceItemFromProduct(product);
        const price = linePrices[phoneModel(product, catalogById).key];
        return price === undefined ? item : { ...item, unitPrice: price, total: price };
      }),
    ]);
    return {
      ok: true,
      text: added.length === 1 ? `Added ${phoneModel(added[0], catalogById).name}, ${added[0].imei}` : `Added ${added.length} phones`,
    };
  };

  const addPhonesWithToast = (products: Product[]) => {
    const result = addPhones(products);
    if (!result.ok) toast({ title: 'Not added', description: result.text, variant: 'destructive' });
    return result.ok;
  };

  /** Finds one scanned IMEI/serial: the unit to sell, why it can't be sold, or null when it was never in inventory. */
  const findUnit = (code: string): Product | string | null => {
    const matches = inventory.filter(p => normalizeImei(p.imei) === code);
    if (matches.length === 0) return null;
    if (items.some(item => matches.some(p => p.id === item.id))) return `${code} is already on this invoice.`;
    return sellableInventory.find(p => matches.includes(p)) ?? `${code} is ${matches[0].status.toLowerCase()} and can't be sold.`;
  };

  /** Adds one or many scanned, typed or pasted IMEIs. Returns null when none of the text is an IMEI we know. */
  const addImeis = (text: string): ScanResult | null => {
    const whole = normalizeImei(text);
    const codes = findUnit(whole) !== null ? [whole] : splitCodes(text);
    const found = codes.map(code => ({ code, unit: findUnit(code) }));
    if (found.every(f => f.unit === null)) return null;
    const units = found.map(f => f.unit).filter((u): u is Product => !!u && typeof u !== 'string');
    const problems = found
      .filter(f => f.unit === null || typeof f.unit === 'string')
      .map(f => (typeof f.unit === 'string' ? f.unit : `${f.code} isn't in inventory.`));
    if (units.length === 0) return { ok: false, text: problems.join(' ') };
    const result = addPhones(units);
    if (!result.ok || problems.length === 0) return result;
    return { ok: false, text: `${result.text}. ${problems.join(' ')}` };
  };

  /** One phone left: add it. Several: open the IMEI list to tick. */
  const pickModel = (model: SaleModel): ScanResult | null => {
    if (model.units.length === 1) return addPhones(model.units);
    setPickerModel(model);
    return null;
  };

  /** Main box: an IMEI, a list of IMEIs, or the UPC / part number on the box. */
  const handleCode = (text: string): ScanResult | null => {
    const result = addImeis(text);
    if (result) return result;
    const product = findCatalogByCode(catalog, text);
    if (!product) return null;
    const model = [...sellableModels.values()].find(m => m.units.some(u => u.catalogId === product.id));
    if (!model) return { ok: false, text: `No ${catalogDisplayName(product)} left in stock to add.` };
    return pickModel(model) ?? { ok: true, text: `${model.name}: pick the IMEIs.` };
  };

  /** Applies the ticked IMEIs of one model: adds the new ones and takes off the unticked ones. */
  const applyPickedImeis = (modelKey: string, ids: string[]) => {
    const picked = new Set(ids);
    const current = phoneGroups.find(g => g.key === modelKey)?.items ?? [];
    const toAdd = (sellableModels.get(modelKey)?.units ?? []).filter(u => picked.has(u.id));
    if (toAdd.length > 0 && !addPhonesWithToast(toAdd)) return;
    const removed = new Set(current.filter(i => !picked.has(i.id)).map(i => i.id));
    if (removed.size > 0) setItems(prev => prev.filter(i => !removed.has(i.id)));
    setPickerModel(null);
  };

  const removeGroup = (group: PhoneGroup) => {
    const ids = new Set(group.items.map(i => i.id));
    setItems(prev => prev.filter(i => !ids.has(i.id)));
    setLinePrices(({ [group.key]: _removed, ...rest }) => rest);
  };

  const setGroupPrice = (group: PhoneGroup, price: number) => {
    const ids = new Set(group.items.map(i => i.id));
    setItems(prev => prev.map(i => (ids.has(i.id) ? { ...i, unitPrice: price, total: price } : i)));
    setLinePrices(prev => ({ ...prev, [group.key]: price }));
  };

  const handleAddCustomItem = () => {
    const newItem: InvoiceItem = {
      id: `custom-${Date.now()}`,
      productName: '',
      description: 'Custom item',
      quantity: 1,
      unitPrice: 0,
      total: 0,
      isCustom: true,
    };
    setItems(prev => [...prev, newItem]);
  };

  const handleAddService = (service: Service) => {
    const serviceItem: InvoiceItem = {
      id: `service-${service.id}-${Date.now()}`,
      productName: service.name,
      description: service.description,
      quantity: 1,
      unitPrice: service.price,
      total: service.price,
      isCustom: true, // Services are treated as custom items for flexibility
    };
    setItems(prev => [...prev, serviceItem]);
  };

  const handleRemoveItem = (itemId: string) => {
    setItems(prev => prev.filter(item => item.id !== itemId));
  };

  const handleItemChange = (itemId: string, field: keyof InvoiceItem, value: string | number) => {
    setItems(prev => prev.map(item => {
      if (item.id === itemId) {
        // Quantity of an IMEI/serial line is always one unit
        if (field === 'quantity' && isSerializedItem(item)) return item;
        const updatedItem = { ...item };
        
        if (field === 'unitPrice' || field === 'quantity') {
            (updatedItem as any)[field] = Number(value) || 0;
        } else {
          (updatedItem as any)[field] = value;
        }

        updatedItem.total = updatedItem.unitPrice * updatedItem.quantity;
        return updatedItem;
      }
      return item;
    }));
  };

  // Memoize expensive calculations
  const calculations = useMemo(() => {
    // Rounded to cents, so a leftover fraction can't leave a paid invoice as "Partial"
    const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    const subtotal = cents(items.reduce((acc, item) => acc + item.total, 0));
    const taxAmount = cents(subtotal * (taxRate / 100));
    const discountAmount = cents(subtotal * (discount / 100));
    const total = cents(subtotal + taxAmount - discountAmount);
    const totalPaid = cents((isCashPayment ? cashAmount : 0) + (isCardPayment ? cardAmount : 0));
    const amountDue = cents(total - totalPaid);
    
    return {
      subtotal,
      taxAmount,
      discountAmount,
      total,
      totalPaid,
      amountDue
    };
  }, [items, taxRate, discount, isCashPayment, cashAmount, isCardPayment, cardAmount]);

  const { subtotal, taxAmount, discountAmount, total, totalPaid, amountDue } = calculations;
  
  
  const handleSave = async () => {
    if (!selectedCustomer) {
      toast({ title: 'Error', description: 'Please select a customer.', variant: 'destructive' });
      return;
    }
    if (items.length === 0 && !isEditMode) {
        toast({ title: 'Error', description: 'Please add at least one item.', variant: 'destructive' });
        return;
    }
    if (isEditMode && !(await confirmChange({
      title: `Change invoice ${invoiceNumber}?`,
      description: 'The saved invoice will be replaced. Phones you took off go back to stock, and phones you added are marked sold.',
      action: 'Save changes',
    }))) return;

    startSavingTransition(async () => {
      const finalCustomerName = isWalkIn && walkInCustomerName.trim() !== ''
        ? `Walk-In - ${walkInCustomerName.trim()}`
        : selectedCustomer.name;

      if (isEditMode && initialInvoice) {
        // Update logic
        const updatedInvoiceData: Omit<Invoice, 'id' | 'createdAt' | 'status'> = {
          invoiceNumber,
          customerId: selectedCustomer.id,
          customerName: finalCustomerName,
          subtotal,
          tax: taxAmount,
          discount: discountAmount,
          total,
          issueDate: initialInvoice.issueDate,
          dueDate: dueDate ? format(dueDate, 'yyyy-MM-dd') : '',
          summary: notes,
          amountPaid: initialInvoice.amountPaid,
          paymentIds: initialInvoice.paymentIds,
        };
        const result = await updateInvoice({
            originalInvoice: initialInvoice,
            updatedInvoice: updatedInvoiceData,
            updatedItems: items,
        });

        if (result.success) {
          toast({ title: 'Invoice Updated!', description: `Invoice ${invoiceNumber} has been successfully updated.` });
          router.push(`/dashboard/invoices/${invoice.id}`);
        } else {
          toast({ title: 'Error', description: result.error || 'Failed to update invoice.', variant: 'destructive' });
        }
      } else {
        // Create logic
        const invoiceData: Omit<Invoice, 'id' | 'createdAt'> = {
          invoiceNumber,
          customerName: finalCustomerName,
          customerId: selectedCustomer.id,
          subtotal,
          tax: taxAmount,
          discount: discountAmount,
          total,
          issueDate: todayIso(),
          dueDate: dueDate ? format(dueDate, 'yyyy-MM-dd') : '',
          summary: notes,
          status: 'Draft', // Status is determined on the server now
          amountPaid: 0, // Server will handle this
          paymentIds: [], // Server will handle this
        };
        
        const result = await sendInvoice({ 
            invoiceData, 
            items, 
            customer: selectedCustomer,
            cashAmount: isCashPayment ? cashAmount : 0,
            cardAmount: isCardPayment ? cardAmount : 0,
        });

        if (result.success) {
          toast({ title: 'Invoice Sent!', description: `Invoice ${result.invoiceNumber ?? invoiceNumber} has been created.` });
          router.push('/dashboard/invoices');
        } else {
          toast({ title: 'Error', description: result.error, variant: 'destructive' });
        }
      }
    });
  };

  const displayedCustomer = isWalkIn && selectedCustomer ? {
    ...selectedCustomer,
    name: walkInCustomerName.trim() !== '' ? `Walk-In - ${walkInCustomerName.trim()}` : 'Walk-In Customer',
    email: '',
    address: ''
  } : selectedCustomer;

  const previewInvoice: InvoiceDetail | null = displayedCustomer ? {
    id: invoice?.id || 'preview-id',
    invoiceNumber,
    customer: displayedCustomer,
    items,
    subtotal,
    tax: taxAmount,
    discount: discountAmount,
    total,
    issueDate: invoice?.issueDate || todayIso(),
    dueDate: dueDate ? format(dueDate, 'yyyy-MM-dd') : '',
    status: invoice?.status || 'Draft',
    summary: notes,
    createdAt: invoice?.createdAt || new Date().toISOString(),
    amountPaid: isEditMode ? invoice.amountPaid : totalPaid,
    paymentIds: invoice?.paymentIds || [],
  } : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{isEditMode ? '' : 'New sale'}</h1>
        <Button variant="outline" onClick={() => setShowPreview(true)} disabled={!previewInvoice || items.length === 0}>
          <Eye className="mr-2 h-4 w-4" /> Preview
        </Button>
      </div>

      {correctedItems.length > 0 && (
        <Alert>
          <AlertTitle>Quantity now follows the IMEIs</AlertTitle>
          <AlertDescription>
            {correctedItems
              .map(i => `${i.productName} (${imeiFromInvoiceItem(i) || 'no IMEI'}) was saved with quantity ${i.quantity}`)
              .join('; ')}
            . It now counts as 1, so the total below changed. Add the missing IMEIs before saving.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Card>
            <CardContent className="grid gap-4 p-4 sm:p-4 sm:grid-cols-[minmax(0,1fr)_170px]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bill-to">Customer</Label>
                  <div className="flex items-center space-x-2">
                    <Switch id="walk-in-switch" checked={isWalkIn} onCheckedChange={setIsWalkIn} />
                    <Label htmlFor="walk-in-switch" className="font-normal">Walk-in</Label>
                  </div>
                </div>
                {isWalkIn ? (
                  <Input
                    placeholder="Name for receipt (optional)"
                    aria-label="Walk-in customer name"
                    value={walkInCustomerName}
                    onChange={(e) => setWalkInCustomerName(e.target.value)}
                  />
                ) : (
                  <CustomerPicker
                    id="bill-to"
                    customers={displayCustomers}
                    value={selectedCustomer?.id}
                    onChange={handleSelectCustomer}
                    onCreated={c => {
                      setCustomers(prev => [...prev, c]);
                      setSelectedCustomer(c);
                    }}
                  />
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="due-date" className="flex h-6 items-center">Due date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id="due-date"
                      variant="outline"
                      className={cn("w-full justify-start text-left font-normal", !dueDate && "text-muted-foreground")}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {dueDate ? format(dueDate, "MMM d, yyyy") : <span>Pick a date</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar mode="single" selected={dueDate} onSelect={setDueDate} initialFocus />
                  </PopoverContent>
                </Popover>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-4 sm:p-4">
              <SaleSearch
                models={[...sellableModels.values()]}
                onCode={handleCode}
                onPickModel={pickModel}
                onPickUnit={unit => addPhones([unit])}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setIsPickerOpen(true)}>
                  <Smartphone className="mr-2 h-4 w-4" /> Browse stock
                </Button>
                <ServicePicker onServiceAdd={handleAddService} />
                <Button variant="outline" size="sm" onClick={handleAddCustomItem}>
                  <Plus className="mr-2 h-4 w-4" /> Custom item
                </Button>
              </div>

              {items.length === 0 && (
                <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                  No items yet. Scan a phone to start.
                </p>
              )}

              {phoneGroups.map(group => (
                <PhoneLine
                  key={group.key}
                  group={group}
                  inventoryById={inventoryById}
                  onScan={text => addImeis(text) ?? { ok: false, text: `${text.trim()} isn't in inventory.` }}
                  onPickImeis={() => setPickerModel(group)}
                  onAddAll={() => addPhonesWithToast(group.available)}
                  onRemoveItem={handleRemoveItem}
                  onRemoveLine={() => removeGroup(group)}
                  onPriceAll={price => setGroupPrice(group, price)}
                  onPriceOne={(id, price) => handleItemChange(id, 'unitPrice', price)}
                />
              ))}

              {otherItems.map(item => (
                <div key={item.id} className="flex flex-wrap items-end gap-x-2 gap-y-2 rounded-lg border p-3 sm:gap-x-4" data-testid="other-line">
                  <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                    <Input
                      value={item.productName}
                      onChange={e => handleItemChange(item.id, 'productName', e.target.value)}
                      className="h-9 font-medium"
                      placeholder="Item name"
                      aria-label="Item name"
                    />
                    {item.description && item.description !== 'Custom item' && (
                      <p className="mt-1 truncate px-1 text-xs text-muted-foreground">{item.description}</p>
                    )}
                  </div>
                  <div className="w-16">
                    <p className="mb-0.5 text-center text-xs text-muted-foreground">Qty</p>
                    <Input
                      type="number"
                      min="1"
                      value={item.quantity || ''}
                      onChange={e => handleItemChange(item.id, 'quantity', e.target.value)}
                      className="h-9 text-center tabular-nums"
                      aria-label={`Quantity of ${item.productName || 'item'}`}
                    />
                  </div>
                  <div className="w-24 sm:w-28">
                    <p className="mb-0.5 text-xs text-muted-foreground">Price each</p>
                    <MoneyInput
                      value={item.unitPrice}
                      onChange={price => handleItemChange(item.id, 'unitPrice', price)}
                      label={`Price of ${item.productName || 'item'}`}
                      className="h-9"
                    />
                  </div>
                  <div className="ml-auto text-right sm:ml-0 sm:w-24">
                    <p className="text-xs text-muted-foreground">Total</p>
                    <p className="flex h-9 items-center justify-end font-semibold tabular-nums">{formatMoney(item.total)}</p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => handleRemoveItem(item.id)} aria-label={`Remove ${item.productName || 'item'}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 p-4 sm:p-4">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Shown on the invoice (optional)"
                rows={2}
              />
            </CardContent>
          </Card>
        </div>

        <Card className="lg:sticky lg:top-4">
          <CardContent className="space-y-3 p-4 sm:p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Summary</h2>
              <span className="text-sm text-muted-foreground">{invoiceNumber}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Phones</span>
              <span className="font-medium tabular-nums" data-testid="phone-count">{phoneCount}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatMoney(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <Label htmlFor="discount" className="flex items-center gap-2 font-normal">
                <span className="w-20">Discount %</span>
                <Input id="discount" type="number" value={discount || ''} onChange={e => setDiscount(parseFloat(e.target.value) || 0)} placeholder="0" className="h-8 w-20" />
              </Label>
              <span className="tabular-nums">{discountAmount > 0 ? `-${formatMoney(discountAmount)}` : formatMoney(0)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <Label htmlFor="tax" className="flex items-center gap-2 font-normal">
                <span className="w-20">Tax %</span>
                <Input id="tax" type="number" value={taxRate || ''} onChange={e => setTaxRate(parseFloat(e.target.value) || 0)} placeholder="0" className="h-8 w-20" />
              </Label>
              <span className="tabular-nums">{formatMoney(taxAmount)}</span>
            </div>
            <Separator />
            <div className="flex justify-between text-lg font-bold">
              <span>Total</span>
              <span className="tabular-nums" data-testid="total">{formatMoney(total)}</span>
            </div>
            {!isEditMode && (
              <>
                <Separator />
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="cash-payment"
                    checked={isCashPayment}
                    onCheckedChange={checked => {
                      setIsCashPayment(!!checked);
                      // Start from what is still owed; the amount can be changed
                      if (checked) setCashAmount(Math.max(0, amountDue));
                    }}
                  />
                  <Label htmlFor="cash-payment" className="flex-1">Cash</Label>
                  <MoneyInput value={isCashPayment ? cashAmount : undefined} onChange={setCashAmount} disabled={!isCashPayment} label="Cash amount" className="h-9 w-32" />
                </div>
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="card-payment"
                    checked={isCardPayment}
                    onCheckedChange={checked => {
                      setIsCardPayment(!!checked);
                      if (checked) setCardAmount(Math.max(0, amountDue));
                    }}
                  />
                  <Label htmlFor="card-payment" className="flex-1">Credit card</Label>
                  <MoneyInput value={isCardPayment ? cardAmount : undefined} onChange={setCardAmount} disabled={!isCardPayment} label="Card amount" className="h-9 w-32" />
                </div>
                <div className={cn("flex justify-between font-bold", amountDue > 0 ? "text-destructive" : "text-success")}>
                  <span>{amountDue >= 0 ? 'Amount due' : 'Change'}</span>
                  <span className="tabular-nums">{formatMoney(Math.abs(amountDue))}</span>
                </div>
              </>
            )}
            <Button className="h-11 w-full" onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isSaving ? 'Saving...' : isEditMode ? 'Save changes' : 'Create invoice'}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Invoice preview</DialogTitle>
          </DialogHeader>
          {previewInvoice && <InvoicePreview invoice={previewInvoice} />}
        </DialogContent>
      </Dialog>

      {pickerModel && (
        <ImeiPicker
          key={pickerModel.key}
          name={pickerModel.name}
          units={[
            ...(phoneGroups.find(g => g.key === pickerModel.key)?.items ?? []).map(i => inventoryById.get(i.id) ?? productFromItem(i)),
            ...(sellableModels.get(pickerModel.key)?.units ?? []),
          ]}
          selectedIds={(phoneGroups.find(g => g.key === pickerModel.key)?.items ?? []).map(i => i.id)}
          onApply={ids => applyPickedImeis(pickerModel.key, ids)}
          onClose={() => setPickerModel(null)}
        />
      )}

      <InventoryPicker
        isOpen={isPickerOpen}
        onOpenChange={setIsPickerOpen}
        inventory={sellableInventory}
        onAddItems={products => {
          if (addPhonesWithToast(products)) setIsPickerOpen(false);
        }}
      />
    </div>
  );
}

/** Model of a phone already on the invoice, also when its stock record is gone. */
function itemModel(item: InvoiceItem, inventoryById: Map<string, Product>, catalogById: Map<string, CatalogProduct>) {
  return phoneModel(inventoryById.get(item.id) ?? productFromItem(item), catalogById);
}

/** Stand-in for a phone whose stock record was removed, built from its invoice line. */
function productFromItem(item: InvoiceItem): Product {
  const imei = imeiFromInvoiceItem(item) || '';
  const specs = (item.description || '').split(' - ').filter(part => part.trim() && part.trim() !== imei);
  return { id: item.id, imei, model: [item.productName, ...specs].join(' '), price: item.unitPrice, status: 'Sold' } as Product;
}
