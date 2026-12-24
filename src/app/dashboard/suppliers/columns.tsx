"use client"

import { ColumnDef } from "@tanstack/react-table"
import { Supplier } from "@/lib/types"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export const columns: ColumnDef<Supplier>[] = [
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => {
      const supplier = row.original;
      return (
        <div className="flex items-center gap-3">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="text-xs">
              {supplier.name.substring(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="grid gap-1">
            <div className="font-semibold">{supplier.name}</div>
            {supplier.contactPerson && (
              <div className="text-xs text-muted-foreground">
                Contact: {supplier.contactPerson}
              </div>
            )}
          </div>
        </div>
      );
    },
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => {
      const email = row.getValue("email") as string;
      return email ? (
        <div className="text-sm">{email}</div>
      ) : (
        <div className="text-xs text-muted-foreground">No email</div>
      );
    },
  },
  {
    accessorKey: "phone",
    header: "Phone",
    cell: ({ row }) => {
      const phone = row.getValue("phone") as string;
      return phone ? (
        <div className="text-sm">{phone}</div>
      ) : (
        <div className="text-xs text-muted-foreground">No phone</div>
      );
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.getValue("status") as string;
      return (
        <Badge 
          variant={status === "active" ? "default" : "secondary"}
          className={cn(
            status === "active" 
              ? "bg-green-100 text-green-800 hover:bg-green-100" 
              : "bg-gray-100 text-gray-800 hover:bg-gray-100"
          )}
        >
          {status}
        </Badge>
      );
    },
  },
  {
    accessorKey: "totalOrders",
    header: "Orders",
    cell: ({ row }) => {
      const totalOrders = row.getValue("totalOrders") as number;
      return (
        <div className="text-sm font-medium">
          {totalOrders || 0}
        </div>
      );
    },
  },
  {
    accessorKey: "totalSpent",
    header: "Total Spent",
    cell: ({ row }) => {
      const totalSpent = row.getValue("totalSpent") as number;
      return (
        <div className="text-sm font-medium">
          ${(totalSpent || 0).toFixed(2)}
        </div>
      );
    },
  },
];
