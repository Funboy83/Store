"use client"

import * as React from "react"
import type { Product } from "@/lib/types"
import { DataTable } from "@/components/inventory/data-table"
import { columns } from "@/components/inventory/columns"
import { cn } from "@/lib/utils"

type StatusView = "available" | "sold" | "both"

const OPTIONS: { value: StatusView; label: string }[] = [
  { value: "available", label: "Available" },
  { value: "sold", label: "Sold" },
  { value: "both", label: "Both" },
]

function inView(p: Product, view: StatusView) {
  if (view === "available") return p.status === "Available"
  if (view === "sold") return p.status === "Sold"
  return p.status === "Available" || p.status === "Sold"
}

/** Phones in Stock list with an Available / Sold / Both switch. Starts on Available so sold phones stay out of the way. */
export function PhoneStockView({ products }: { products: Product[] }) {
  const [view, setView] = React.useState<StatusView>("available")
  const visible = React.useMemo(() => products.filter(p => inView(p, view)), [products, view])

  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Show phones" className="inline-flex h-10 w-fit items-center rounded-md border bg-card p-1">
        {OPTIONS.map(o => {
          const count = products.filter(p => inView(p, o.value)).length
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={view === o.value}
              onClick={() => setView(o.value)}
              className={cn(
                "h-8 rounded px-3 text-sm font-medium transition-colors",
                view === o.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {o.label} <span className="ml-1 tabular-nums opacity-70">{count}</span>
            </button>
          )
        })}
      </div>
      <DataTable columns={columns} data={visible} />
    </div>
  )
}
