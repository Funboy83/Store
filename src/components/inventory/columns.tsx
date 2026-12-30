
"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import { MoreHorizontal } from "lucide-react"
import { Badge } from "@/components/ui/badge"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Product } from "@/lib/types"
import { deleteProduct, restoreProduct } from "@/lib/actions/inventory"
import { useToast } from "@/hooks/use-toast"

function RestoreButton({ product }: { product: Product }) {
  const { toast } = useToast()
  const [restoring, setRestoring] = React.useState(false)

  const handleRestore = async () => {
    setRestoring(true)
    const result = await restoreProduct(product.id)
    setRestoring(false)
    toast(result.success
      ? { title: "Phone restored", description: `${product.imei} is ${result.status === "Sold" ? "sold" : "available"} again.` }
      : { title: "Not restored", description: result.error, variant: "destructive" })
  }

  return <Button variant="outline" size="sm" disabled={restoring} onClick={handleRestore}>Restore</Button>
}

export const columns: ColumnDef<Product>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "date",
    header: "Date Added",
    cell: ({ row }) => {
      const dateString = row.getValue("date") as string;
      // Dates from firestore are 'YYYY-MM-DD'. We need to parse them as UTC to prevent timezone shifts.
      const date = new Date(`${dateString}T00:00:00Z`);
      const formattedDate = date.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          timeZone: 'UTC'
      });
      return <span>{formattedDate}</span>
    },
  },
  {
    accessorKey: "imei",
    header: "IMEI",
  },
  {
    accessorKey: "model",
    header: "Product",
    cell: ({ row }) => {
      const product = row.original
      return (
        <div>
          <div className="font-medium">{product.model}</div>
          <div className="text-sm text-muted-foreground">{product.brand}</div>
        </div>
      )
    }
  },
  {
    accessorKey: "color",
    header: "Color",
  },
  {
    accessorKey: "storage",
    header: "Storage",
  },
    {
    accessorKey: "grade",
    header: "Grade",
    cell: ({ row }) => {
      return <Badge variant="outline">{row.getValue("grade")}</Badge>
    }
  },
  {
    accessorKey: "condition",
    header: "Condition",
    cell: ({ row }) => {
      return <Badge variant="secondary">{row.getValue("condition")}</Badge>
    }
  },
  {
    accessorKey: "price",
    header: () => <div className="text-right">Price</div>,
    cell: ({ row }) => {
      const price = parseFloat(row.getValue("price"))
      const formatted = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(price)

      return <div className="text-right font-medium">{formatted}</div>
    },
  },
  {
    accessorKey: "carrier",
    header: "Carrier",
  },
  {
    accessorKey: "battery",
    header: "Battery",
    cell: ({ row }) => {
        const battery = row.getValue("battery") as number;
        return (
            <div className="flex items-center gap-2">
                <div className="h-2.5 w-2.5 rounded-full" style={{ 
                    backgroundColor: battery > 80 ? 'hsl(var(--primary))' : battery > 50 ? 'hsl(var(--yellow-500))' : 'hsl(var(--destructive))' 
                }}></div>
                {battery}%
            </div>
        )
    }
  },
  {
    accessorKey: "cost",
    header: "Cost",
    cell: ({ row }) => {
      const cost = row.original.cost
      return cost === undefined || cost === null ? <span className="text-muted-foreground">—</span> : `$${Number(cost).toFixed(2)}`
    }
  },
  {
    accessorKey: "supplierName",
    header: "Supplier",
    cell: ({ row }) => {
      const p = row.original
      if (!p.supplierName) return <span className="text-muted-foreground">—</span>
      return (
        <div>
          <div>{p.supplierName}</div>
          {p.receiptNumber && <div className="text-xs text-muted-foreground">{p.receiptNumber}</div>}
        </div>
      )
    }
  },
   {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.getValue("status") as string;
      if (status === "Deleted") return <RestoreButton product={row.original} />
      return <Badge variant={status === 'Available' ? 'success' : 'secondary'}>{status}</Badge>
    }
  },
  {
    id: "actions",
    cell: function Actions({ row }) {
      const product = row.original
      const { toast } = useToast()

      const handleDelete = async () => {
        const result = await deleteProduct(product);
        if (result.success) {
            toast({
                title: "Phone deleted",
                description: "You can restore it from the Deleted list.",
            });
        } else {
            toast({
                title: "Error",
                description: result.error,
                variant: "destructive",
            });
        }
      }

      if (product.status === "Deleted") return null // Restore is in the Status column

      return (
        <AlertDialog>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0">
                <span className="sr-only">Open menu</span>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => navigator.clipboard.writeText(product.id)}
              >
                Copy product ID
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <AlertDialogTrigger asChild>
                <DropdownMenuItem className="text-destructive">
                  Delete phone
                </DropdownMenuItem>
              </AlertDialogTrigger>
            </DropdownMenuContent>
          </DropdownMenu>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {product.model} {product.imei}?</AlertDialogTitle>
              <AlertDialogDescription>
                {product.status === "Sold" && "This phone was sold. It will leave your Sold list, but its invoice stays the same. "}
                You can restore it any time from the Deleted list.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )
    },
  },
]
