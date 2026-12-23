

"use client"

import { useState } from "react"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import type { InvoiceDetail } from "@/lib/types"
import { Wallet, Printer } from "lucide-react"
import { groupItemsForDisplay } from "@/lib/sale-lines"
import { formatMoney } from "@/lib/utils"
import { Logo } from "../logo"
import { Badge } from "../ui/badge"
import { PdfDownloadModal } from "./pdf-download-modal"

interface InvoicePreviewProps {
  invoice: InvoiceDetail;
  isEdited?: boolean;
}

export function InvoicePreview({ invoice, isEdited = false }: InvoicePreviewProps) {
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  
  const handlePdfDownload = () => {
    setIsPdfModalOpen(true);
  };



  const getStatusVariant = (status?: InvoiceDetail['status']) => {
    switch (status) {
      case 'Paid':
        return 'default';
      case 'Partial':
        return 'secondary';
      case 'Unpaid':
      case 'Overdue':
        return 'destructive';
      default:
        return 'outline';
    }
  }

  const lines = groupItemsForDisplay(invoice.items);
  const isActive = invoice.status !== 'Voided';

  return (
    <>
      <div className="flex items-center gap-4 print:hidden">
        <div className="flex-1" />
        <Button onClick={handlePdfDownload} variant="default">
          <Printer className="mr-2 h-4 w-4" />
          Print / PDF
        </Button>
      </div>
      
      {invoice.payments && invoice.payments.length > 0 && (
          <Card className="w-full max-w-4xl mx-auto mb-4 print:hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5" />
                Payment History
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {invoice.payments.map(payment => (
                  <div key={payment.id} className="p-3 bg-muted/50 rounded-lg">
                      <div className="flex justify-between items-center">
                          <p className="font-semibold text-sm">
                              Payment on {new Date(payment.paymentDate).toLocaleDateString()}
                          </p>
                          <p className="font-bold text-lg text-green-600">
                              {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(payment.amountPaid)}
                          </p>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                          {payment.tenderDetails.map((tender, index) => (
                              <Badge key={index} variant="secondary">
                                  {tender.method}: {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(tender.amount)}
                              </Badge>
                          ))}
                      </div>
                      {payment.notes && (
                           <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">Note: {payment.notes}</p>
                      )}
                  </div>
              ))}
            </CardContent>
          </Card>
      )}


      <Card className="w-full max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 print:shadow-none print:border-0 print:p-0">
        <CardHeader>
          <div className="flex items-start justify-between">
            <Logo isCollapsed={false} />
            <div className="text-right">
              <h1 className="text-2xl font-bold">Invoice</h1>
              <p className="text-muted-foreground">{invoice.invoiceNumber}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-2">
            {isActive && <Badge variant="default" className="bg-green-600">Active</Badge>}
            {isEdited && <Badge variant="secondary">Edited</Badge>}
          </div>
          <Separator className="my-4" />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <h3 className="font-semibold text-muted-foreground">Bill To:</h3>
              <p>{invoice.customer.name}</p>
              <p>{invoice.customer.email}</p>
              {invoice.customer.address && <p>{invoice.customer.address}</p>}
            </div>
            <div className="text-right grid gap-1">
              <p><span className="font-semibold text-muted-foreground">Issue Date:</span> {invoice.issueDate}</p>
              <p><span className="font-semibold text-muted-foreground">Due Date:</span> {invoice.dueDate}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table className="border [&_td]:border [&_td]:py-2 [&_th]:border [&_th]:text-center">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">#</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Qty</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line, index) => (
                <TableRow key={line.key} className="break-inside-avoid">
                  <TableCell className="text-center">{index + 1}</TableCell>
                  <TableCell>
                    {line.name}{line.imeis.length > 0 && `: ${line.imeis.join(', ')}`}
                    {line.detail && <p className="text-xs text-muted-foreground">{line.detail}</p>}
                  </TableCell>
                  <TableCell className="text-center">{line.quantity}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(line.unitPrice)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(line.total)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell colSpan={2} className="text-center">Total Items</TableCell>
                <TableCell className="text-center">{lines.reduce((sum, line) => sum + Number(line.quantity), 0)}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">{formatMoney(invoice.subtotal)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
         <CardFooter className="flex flex-col items-end gap-4 p-6">
            <Separator />
             <div className="w-full max-w-xs space-y-2">
                <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>${invoice.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                    <span className="text-muted-foreground">Discount</span>
                    <span>-${invoice.discount?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="flex justify-between">
                    <span className="text-muted-foreground">Tax</span>
                    <span>${invoice.tax.toFixed(2)}</span>
                </div>
                 <div className="flex justify-between">
                    <span className="text-muted-foreground">Amount Paid</span>
                    <span className="text-green-600">-${invoice.amountPaid?.toFixed(2) || '0.00'}</span>
                </div>
                <Separator />
                <div className="flex justify-between font-bold text-lg">
                    <span>Amount Due</span>
                    <span>${(invoice.total - (invoice.amountPaid || 0)).toFixed(2)}</span>
                </div>
            </div>
            {invoice.summary && (
              <div className="w-full pt-4 text-left">
                  <h3 className="font-semibold">Summary</h3>
                  <p className="text-sm text-muted-foreground p-4 bg-muted rounded-md">{invoice.summary}</p>
              </div>
            )}
             <div className="w-full pt-8 text-center text-xs text-muted-foreground">
                Thank you for your business!
            </div>
        </CardFooter>
      </Card>
      
      <PdfDownloadModal
        invoice={invoice}
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
      />
    </>
  );
}
