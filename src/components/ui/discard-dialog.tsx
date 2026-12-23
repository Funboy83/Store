'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';

interface DiscardDialogProps {
  open: boolean;
  title: string;
  discardLabel: string;
  onKeep: () => void;
  onDiscard: () => void;
}

/** "You'll lose what you entered" question. Escape and the first focused button keep the work. */
export function DiscardDialog({ open, title, discardLabel, onKeep, onDiscard }: DiscardDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={next => !next && onKeep()}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>What you entered isn&apos;t saved yet and will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep working</AlertDialogCancel>
          <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={onDiscard}>
            {discardLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
