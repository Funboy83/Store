'use client';

import { useState } from 'react';
import { Check, Copy, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { RepairJob } from '@/lib/types';
import { readyMessage } from './job-status';

/** Offers the "your phone is ready" text. Nothing is sent until the person sends it from their own phone. */
export function ReadyTextDialog({ job, onClose }: { job: RepairJob | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!job) return null;
  const message = readyMessage(job);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const close = () => {
    setCopied(false);
    onClose();
  };

  return (
    <Dialog open onOpenChange={open => !open && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Tell {job.customerName} it&apos;s ready?</DialogTitle>
          <DialogDescription>
            {job.customerPhone ? `Opens a text to ${job.customerPhone} with this message.` : 'No phone number saved for this customer.'}
          </DialogDescription>
        </DialogHeader>
        <p className="select-text rounded-xl bg-muted p-4 text-sm">{message}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={close}>Not now</Button>
          <Button variant="outline" onClick={copy}>
            {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
          {job.customerPhone && (
            <Button asChild>
              <a href={`sms:${job.customerPhone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(message)}`}>
                <MessageSquare className="mr-2 h-4 w-4" />
                Text customer
              </a>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
