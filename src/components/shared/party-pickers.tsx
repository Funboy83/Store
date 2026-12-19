'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { useToast } from '@/hooks/use-toast';
import { QuickPicker, type QuickPickerItem } from '@/components/shared/quick-picker';
import { QuickAddDialog } from '@/components/shared/quick-add-dialog';
import { quickAddCustomer } from '@/lib/actions/customers';
import { createSupplier } from '@/lib/actions/suppliers';
import type { Customer, Supplier } from '@/lib/types';

const joinParts = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

interface SupplierPickerProps {
  suppliers: Supplier[];
  value: string;
  onChange: (id: string) => void;
  /** Called after a supplier is added from the pop-up, before it is selected */
  onCreated: (supplier: Supplier) => void;
  id?: string;
}

/** Type to search suppliers; add a new one in a small pop-up. */
export function SupplierPicker({ suppliers, value, onChange, onCreated, id }: SupplierPickerProps) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [typed, setTyped] = useState('');

  const items: QuickPickerItem[] = useMemo(
    () =>
      suppliers.map(s => ({
        id: s.id,
        name: s.name,
        phone: s.phone,
        extra: [s.contactPerson, s.email],
        subtitle: joinParts(s.contactPerson, s.phone),
      })),
    [suppliers]
  );

  return (
    <>
      <QuickPicker
        id={id}
        items={items}
        value={value}
        onChange={onChange}
        noun="supplier"
        placeholder={suppliers.length ? 'Search supplier...' : 'No suppliers yet, add one'}
        searchPlaceholder="Type supplier name or phone"
        onAddNew={text => {
          setTyped(text);
          setAddOpen(true);
        }}
      />
      <QuickAddDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        noun="supplier"
        initialText={typed}
        showContactPerson
        existing={suppliers}
        onUseExisting={onChange}
        onSubmit={async values => {
          const result = await createSupplier({
            name: values.name,
            phone: values.phone || undefined,
            email: values.email || undefined,
            contactPerson: values.contactPerson || undefined,
          });
          if (!result.success || !result.supplierId) return { success: false, error: result.error };
          const now = new Date().toISOString();
          const supplier: Supplier = {
            id: result.supplierId,
            name: values.name,
            phone: values.phone || undefined,
            email: values.email || undefined,
            contactPerson: values.contactPerson || undefined,
            createdAt: now,
            updatedAt: now,
            totalOrders: 0,
            totalSpent: 0,
            status: 'active',
          };
          onCreated(supplier);
          onChange(supplier.id);
          toast({ title: 'Supplier added', description: supplier.name });
          return { success: true };
        }}
      />
    </>
  );
}

interface CustomerPickerProps {
  customers: Customer[];
  value?: string;
  onChange: (id: string) => void;
  onCreated: (customer: Customer) => void;
  disabled?: boolean;
  renderSelected?: (item: QuickPickerItem) => ReactNode;
  id?: string;
}

/** Type to search customers by name or phone; add a new one in a small pop-up. */
export function CustomerPicker({ customers, value, onChange, onCreated, disabled, renderSelected, id }: CustomerPickerProps) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [typed, setTyped] = useState('');

  const items: QuickPickerItem[] = useMemo(
    () =>
      customers.map(c => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        extra: [c.email],
        subtitle: joinParts(c.phone, c.email),
      })),
    [customers]
  );

  return (
    <>
      <QuickPicker
        id={id}
        items={items}
        value={value}
        onChange={onChange}
        noun="customer"
        disabled={disabled}
        renderSelected={renderSelected}
        placeholder="Search customer by name or phone..."
        searchPlaceholder="Type customer name or phone"
        onAddNew={text => {
          setTyped(text);
          setAddOpen(true);
        }}
      />
      <QuickAddDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        noun="customer"
        initialText={typed}
        existing={customers}
        onUseExisting={onChange}
        onSubmit={async values => {
          const result = await quickAddCustomer({ name: values.name, phone: values.phone, email: values.email });
          if (!result.success) return { success: false, error: result.error };
          onCreated(result.customer);
          onChange(result.customer.id);
          toast({ title: 'Customer added', description: result.customer.name });
          return { success: true };
        }}
      />
    </>
  );
}
