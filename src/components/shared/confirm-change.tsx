'use client';

import { useEffect, useState } from 'react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';

export type ConfirmOptions = {
  title: string;
  /** What will change in the store's saved data. */
  description: string;
  action: string;
  destructive?: boolean;
};

type Request = ConfirmOptions & { answer: (ok: boolean) => void };

let show: ((request: Request) => void) | null = null;

/**
 * Asks before saved data is changed or deleted: `if (!(await confirmChange({...}))) return;`
 * New records (a sale, a new customer) don't need it.
 */
export function confirmChange(options: ConfirmOptions): Promise<boolean> {
  return new Promise(answer => {
    if (show) show({ ...options, answer });
    else answer(window.confirm(`${options.title}\n\n${options.description}`));
  });
}

/** Shows the questions asked with confirmChange. Mounted once, in the dashboard shell. */
export function ConfirmChangeHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    show = next => {
      setRequest(next);
      setOpen(true);
    };
    return () => {
      show = null;
    };
  }, []);

  const reply = (ok: boolean) => {
    request?.answer(ok); // only the first answer counts
    setOpen(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={next => !next && reply(false)}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title}</AlertDialogTitle>
          <AlertDialogDescription>{request?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={request?.destructive ? buttonVariants({ variant: 'destructive' }) : undefined}
            onClick={() => reply(true)}
          >
            {request?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
