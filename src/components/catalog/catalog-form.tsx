'use client';

import { confirmChange } from '@/components/shared/confirm-change';
import { useActionState, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useConfirmLeave } from '@/components/shared/unsaved-changes';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { AddableCombobox } from '@/components/inventory/addable-combobox';
import {
  getBrandOptions, addBrandOption,
  getStorageOptions, addStorageOption,
  getColorOptions, addColorOption,
  getCarrierOptions, addCarrierOption,
} from '@/lib/actions/options';
import { addCatalogProduct, updateCatalogProduct, type CatalogFormState } from '@/lib/actions/catalog';
import type { CatalogProduct } from '@/lib/types';

function SubmitButton({ isEdit }: { isEdit: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Saving...' : isEdit ? 'Save changes' : 'Add to catalog'}
    </Button>
  );
}

type CatalogFormProps = {
  product?: CatalogProduct;
  /** Pre-fills the UPC, e.g. after scanning a box that isn't in the catalog yet. */
  initialUpc?: string;
  /** Pre-fills the model, e.g. from what was typed in a product search box. */
  initialModel?: string;
  /** Pre-fills the part number, e.g. MG1D4LL/A typed in a product search box. */
  initialPartNumber?: string;
  /** When set, called with the new/updated product id instead of going back to the catalog list. */
  onSaved?: (id: string) => void;
  onCancel?: () => void;
};

export function CatalogForm({ product, initialUpc, initialModel, initialPartNumber, onSaved, onCancel }: CatalogFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const confirmLeave = useConfirmLeave();
  const isEdit = !!product;
  const action = isEdit ? updateCatalogProduct.bind(null, product.id) : addCatalogProduct;
  const [state, dispatch] = useActionState<CatalogFormState, FormData>(action, {});

  useEffect(() => {
    if (state.success) {
      toast({ title: isEdit ? 'Product updated' : 'Product added', description: 'The phone catalog has been updated.' });
      const id = product?.id ?? state.id;
      if (onSaved && id) onSaved(id);
      else router.push('/dashboard/catalog');
    } else if (state.errors?._form) {
      toast({ title: 'Error', description: state.errors._form.join(', '), variant: 'destructive' });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const e = state.errors || {};

  const confirmed = useRef(false);
  const askFirst = async (event: React.FormEvent<HTMLFormElement>) => {
    if (!isEdit || confirmed.current) {
      confirmed.current = false;
      return;
    }
    event.preventDefault();
    const form = event.currentTarget;
    if (!(await confirmChange({
      title: 'Change this model?',
      description: 'The saved catalog details will be replaced. Phones already in stock keep the name and price they have now.',
      action: 'Save changes',
    }))) return;
    confirmed.current = true;
    form.requestSubmit();
  };

  return (
    <form action={dispatch} onSubmit={askFirst}>
      <Card>
        <CardHeader>
          <CardTitle>{isEdit ? 'Edit catalog product' : 'New catalog product'}</CardTitle>
          <CardDescription>
            A catalog product is a phone model, without an IMEI. You add the actual phones, each with its IMEI or serial,
            when you receive stock on a purchase receipt.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <AddableCombobox formControlName="brand" label="Brand" fetchOptions={getBrandOptions} addOption={addBrandOption} error={e.brand} defaultValue={product?.brand} />
          <div className="space-y-2">
            <Label htmlFor="model">Model</Label>
            <Input id="model" name="model" placeholder="e.g. iPhone 15 Pro" defaultValue={product?.model ?? initialModel} />
            {e.model && <p className="text-sm text-destructive">{e.model}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="upc">UPC / barcode</Label>
            <Input id="upc" name="upc" inputMode="numeric" placeholder="Scan the box barcode, e.g. 195950621426" defaultValue={product?.upc || initialUpc} />
            {e.upc ? <p className="text-sm text-destructive">{e.upc}</p> : <p className="text-xs text-muted-foreground">Optional. Each UPC can belong to only one product.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="partNumber">Part / model number</Label>
            <Input id="partNumber" name="partNumber" placeholder="e.g. MG1D4LL/A" defaultValue={product?.partNumber ?? initialPartNumber} />
            {e.partNumber ? <p className="text-sm text-destructive">{e.partNumber}</p> : <p className="text-xs text-muted-foreground">Optional. Unique per color and storage (not the shared &quot;Model A3260&quot;).</p>}
          </div>
          <AddableCombobox formControlName="storage" label="Storage" fetchOptions={getStorageOptions} addOption={addStorageOption} error={e.storage} defaultValue={product?.storage} />
          <AddableCombobox formControlName="color" label="Color" fetchOptions={getColorOptions} addOption={addColorOption} error={e.color} defaultValue={product?.color} />
          <AddableCombobox formControlName="carrier" label="Carrier (optional)" fetchOptions={getCarrierOptions} addOption={addCarrierOption} error={e.carrier} defaultValue={product?.carrier} />
          <div className="space-y-2">
            <Label htmlFor="price">Sale price</Label>
            <Input id="price" name="price" type="number" step="0.01" min="0" placeholder="e.g. 899.00" defaultValue={product?.price} />
            {e.price && <p className="text-sm text-destructive">{e.price}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="cost">Usual cost (optional)</Label>
            <Input id="cost" name="cost" type="number" step="0.01" min="0" placeholder="Filled in on receipts" defaultValue={product?.cost} />
            {e.cost && <p className="text-sm text-destructive">{e.cost}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="warrantyMonths">Warranty (months, optional)</Label>
            <Input id="warrantyMonths" name="warrantyMonths" type="number" min="0" max="120" placeholder="e.g. 12" defaultValue={product?.warrantyMonths} />
            {e.warrantyMonths && <p className="text-sm text-destructive">{e.warrantyMonths}</p>}
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea id="notes" name="notes" rows={2} defaultValue={product?.notes} />
          </div>
        </CardContent>
        <CardFooter className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => (onCancel ? onCancel() : confirmLeave(() => router.push('/dashboard/catalog')))}>Cancel</Button>
          <SubmitButton isEdit={isEdit} />
        </CardFooter>
      </Card>
    </form>
  );
}
