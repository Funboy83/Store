'use client';

import { useState } from 'react';
import { Edit, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EditCustomerDialog } from '@/components/shared/edit-contact-dialog';
import type { Customer } from '@/lib/types';

/** Text (or email) a customer who owes money, with the message already written. */
export function SendReminderButton({ customer }: { customer: Customer }) {
  if (customer.debt <= 0 || (!customer.phone && !customer.email)) return null;
  const owed = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(customer.debt);
  const message = encodeURIComponent(`Hi ${customer.name}, a friendly reminder that your balance with us is ${owed}. Thank you!`);
  const href = customer.phone
    ? `sms:${customer.phone.replace(/[^\d+]/g, '')}?&body=${message}`
    : `mailto:${customer.email}?subject=${encodeURIComponent('Balance reminder')}&body=${message}`;
  return (
    <Button variant="outline" asChild>
      <a href={href}>
        <MessageSquare className="mr-2 h-4 w-4" />
        Send Reminder
      </a>
    </Button>
  );
}

export function EditCustomerButton({ customer }: { customer: Customer }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Edit className="mr-2 h-4 w-4" />
        Edit Customer
      </Button>
      <EditCustomerDialog customer={customer} open={open} onOpenChange={setOpen} />
    </>
  );
}
