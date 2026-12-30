'use client';

import { confirmChange } from '@/components/shared/confirm-change';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { updateCustomer } from '@/lib/actions/customers';
import { updateSupplier } from '@/lib/actions/suppliers';
import type { Customer, Supplier } from '@/lib/types';

interface Field {
  key: string;
  label: string;
  type?: string;
  long?: boolean;
}

interface EditContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  noun: 'customer' | 'supplier';
  fields: Field[];
  initial: Record<string, string>;
  onSave: (values: Record<string, string>) => Promise<{ success: boolean; error?: string }>;
}

function EditContactDialog({ open, onOpenChange, noun, fields, initial, onSave }: EditContactDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto" confirmClose="typing">
        <DialogHeader>
          <DialogTitle>Edit {noun}</DialogTitle>
          <DialogDescription>Change the details and save.</DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so it always starts from the saved details */}
        <EditContactForm noun={noun} fields={fields} initial={initial} onSave={onSave} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EditContactForm({
  noun,
  fields,
  initial,
  onSave,
  onClose,
}: Omit<EditContactDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!(await confirmChange({
      title: `Change this ${noun}?`,
      description: `The saved details of ${initial.name || `this ${noun}`} will be replaced.`,
      action: 'Save changes',
    }))) return;
    setSaving(true);
    try {
      const trimmed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]));
      const result = await onSave(trimmed);
      if (!result.success) {
        toast({ title: `Could not save the ${noun}`, description: result.error, variant: 'destructive' });
        return;
      }
      toast({ title: 'Saved', description: trimmed.name });
      onClose();
      router.refresh();
    } catch (error) {
      console.error(`Error saving ${noun}:`, error);
      toast({ title: `Could not save the ${noun}`, description: 'Please try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      {fields.map(field => {
        const id = `edit-${noun}-${field.key}`;
        const props = {
          id,
          value: values[field.key] ?? '',
          disabled: saving,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setValues(prev => ({ ...prev, [field.key]: e.target.value })),
        };
        return (
          <div key={field.key} className={field.long ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
            <Label htmlFor={id}>{field.label}</Label>
            {field.long ? (
              <Textarea rows={2} {...props} />
            ) : (
              <Input type={field.type ?? 'text'} required={field.key === 'name'} {...props} />
            )}
          </div>
        );
      })}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save
        </Button>
      </div>
    </form>
  );
}

const CUSTOMER_FIELDS: Field[] = [
  { key: 'name', label: 'Name *' },
  { key: 'phone', label: 'Phone', type: 'tel' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'address', label: 'Address', long: true },
  { key: 'notes', label: 'Notes', long: true },
];

const SUPPLIER_FIELDS: Field[] = [
  { key: 'name', label: 'Name *' },
  { key: 'contactPerson', label: 'Contact person' },
  { key: 'phone', label: 'Phone', type: 'tel' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'website', label: 'Website' },
  { key: 'paymentTerms', label: 'Payment terms' },
  { key: 'taxId', label: 'Tax ID' },
  { key: 'address', label: 'Address', long: true },
  { key: 'notes', label: 'Notes', long: true },
];

const pick = (source: object, fields: Field[]) =>
  Object.fromEntries(fields.map(f => [f.key, String((source as Record<string, unknown>)[f.key] ?? '')]));

interface DialogState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditCustomerDialog({ customer, ...state }: DialogState & { customer: Customer }) {
  return (
    <EditContactDialog
      {...state}
      noun="customer"
      fields={CUSTOMER_FIELDS}
      initial={pick(customer, CUSTOMER_FIELDS)}
      onSave={values => updateCustomer(customer.id, { ...values, name: values.name })}
    />
  );
}

export function EditSupplierDialog({ supplier, ...state }: DialogState & { supplier: Supplier }) {
  return (
    <EditContactDialog
      {...state}
      noun="supplier"
      fields={SUPPLIER_FIELDS}
      initial={pick(supplier, SUPPLIER_FIELDS)}
      onSave={values => updateSupplier(supplier.id, values)}
    />
  );
}
