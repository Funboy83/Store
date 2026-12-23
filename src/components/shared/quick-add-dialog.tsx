'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { digitsOnly, foldText, looksLikePhone } from '@/lib/search-utils';

export type QuickAddValues = { name: string; phone: string; email: string; contactPerson: string };

export type QuickAddExisting = { id: string; name: string; phone?: string };

interface QuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** e.g. "customer" or "supplier" */
  noun: string;
  /** What the person had typed in the search box; fills name or phone */
  initialText?: string;
  showContactPerson?: boolean;
  /** Existing records, used to warn about duplicates */
  existing: QuickAddExisting[];
  onUseExisting: (id: string) => void;
  onSubmit: (values: QuickAddValues) => Promise<{ success: boolean; error?: string }>;
}

const empty: QuickAddValues = { name: '', phone: '', email: '', contactPerson: '' };

/** Small pop-up to add a customer or supplier without leaving the page. */
export function QuickAddDialog({
  open,
  onOpenChange,
  noun,
  initialText = '',
  showContactPerson,
  existing,
  onUseExisting,
  onSubmit,
}: QuickAddDialogProps) {
  const [values, setValues] = useState<QuickAddValues>(empty);
  const [error, setError] = useState('');
  const [isSaving, startSaving] = useTransition();

  useEffect(() => {
    if (!open) return;
    const text = initialText.trim();
    setValues(looksLikePhone(text) ? { ...empty, phone: text } : { ...empty, name: text });
    setError('');
  }, [open, initialText]);

  const duplicate = useMemo(() => {
    const phone = digitsOnly(values.phone);
    if (phone.length >= 7) {
      const byPhone = existing.find(e => digitsOnly(e.phone) === phone);
      if (byPhone) return { match: byPhone, reason: 'phone number' };
    }
    const name = foldText(values.name);
    if (name.length >= 2) {
      const byName = existing.find(e => foldText(e.name) === name);
      if (byName) return { match: byName, reason: 'name' };
    }
    return null;
  }, [values.phone, values.name, existing]);

  const set = (field: keyof QuickAddValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues(v => ({ ...v, [field]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (values.name.trim().length < 2) {
      setError('Enter a name (at least 2 letters).');
      return;
    }
    setError('');
    startSaving(async () => {
      const result = await onSubmit({
        name: values.name.trim(),
        phone: values.phone.trim(),
        email: values.email.trim(),
        contactPerson: values.contactPerson.trim(),
      });
      if (result.success) onOpenChange(false);
      else setError(result.error || `Could not add the ${noun}.`);
    });
  };

  const nameFirst = !looksLikePhone(initialText.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" confirmClose="typing">
        <DialogHeader>
          <DialogTitle>New {noun}</DialogTitle>
          <DialogDescription>Only the name is needed. You can fill in the rest later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={`quick-${noun}-name`}>Name</Label>
            <Input
              id={`quick-${noun}-name`}
              value={values.name}
              onChange={set('name')}
              autoFocus={nameFirst}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`quick-${noun}-phone`}>Phone</Label>
            <Input
              id={`quick-${noun}-phone`}
              type="tel"
              value={values.phone}
              onChange={set('phone')}
              autoFocus={!nameFirst}
              autoComplete="off"
            />
          </div>
          {showContactPerson && (
            <div className="space-y-1.5">
              <Label htmlFor={`quick-${noun}-contact`}>Contact person</Label>
              <Input id={`quick-${noun}-contact`} value={values.contactPerson} onChange={set('contactPerson')} autoComplete="off" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`quick-${noun}-email`}>Email</Label>
            <Input id={`quick-${noun}-email`} type="email" value={values.email} onChange={set('email')} autoComplete="off" />
          </div>

          {duplicate && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
              A {noun} with this {duplicate.reason} already exists: <strong>{duplicate.match.name}</strong>
              {duplicate.match.phone ? ` (${duplicate.match.phone})` : ''}.{' '}
              <button
                type="button"
                className="font-medium underline"
                onClick={() => {
                  onUseExisting(duplicate.match.id);
                  onOpenChange(false);
                }}
              >
                Use them
              </button>
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter className="gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add {noun}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
