'use client';

import React from 'react';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Printer } from 'lucide-react';
import { InvoiceDetail } from '@/lib/types';
import { generatePuppeteerPrintTemplate } from '@/lib/print-templates';

interface PdfDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: InvoiceDetail;
}

export function PdfDownloadModal({ isOpen, onClose, invoice }: PdfDownloadModalProps) {
  const { toast } = useToast();

  /** Opens the printable invoice in a new window, and the print dialog when asked. */
  const openInvoice = (print: boolean) => {
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) {
      toast({ title: 'Pop-up blocked', description: 'Allow pop-ups for this site to print invoices.', variant: 'destructive' });
      return;
    }
    printWindow.document.write(generatePuppeteerPrintTemplate(invoice));
    printWindow.document.close();
    if (print) {
      printWindow.focus();
      printWindow.print();
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Print invoice</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4">
          <div className="text-sm text-muted-foreground">
            Invoice {invoice.invoiceNumber} for {invoice.customer.name}.
          </div>
          
          <div className="flex flex-col gap-3">
            <Button onClick={() => openInvoice(false)} variant="outline" className="w-full">
              Preview Invoice
            </Button>
            <Button onClick={() => openInvoice(true)} className="w-full">
              <Printer className="mr-2 h-4 w-4" />
              Print or save as PDF
            </Button>
          </div>
          
          <div className="text-xs text-muted-foreground">
            To get a PDF file, choose “Save as PDF” as the printer.
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}