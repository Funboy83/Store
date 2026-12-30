"use client"

import * as React from "react"
import type { Product } from "@/lib/types"
import { DataTable } from "@/components/inventory/data-table"
import { columns } from "@/components/inventory/columns"
import { GroupedStock } from "@/components/inventory/grouped-stock"
import { cn } from "@/lib/utils"

type StatusView = "available" | "sold" | "both" | "deleted"

const OPTIONS: { value: StatusView; label: string }[] = [
  { value: "available", label: "Available" },
  { value: "sold", label: "Sold" },
  { value: "both", label: "Both" },
  { value: "deleted", label: "Deleted" },
]

type Layout = "grouped" | "list"

const LAYOUTS: { value: Layout; label: string }[] = [
  { value: "grouped", label: "Grouped" },
  { value: "list", label: "Every phone" },
]

function inView(p: Product, view: StatusView) {
  if (view === "available") return p.status === "Available"
  if (view === "sold") return p.status === "Sold"
  if (view === "deleted") return p.status === "Deleted"
  return p.status === "Available" || p.status === "Sold"
}

function Switch<T extends string>({ label, options, value, onChange }: {
  label: string
  options: { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-10 w-fit max-w-full overflow-x-auto items-center rounded-md border bg-card p-1">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 whitespace-nowrap rounded px-3 text-sm font-medium transition-colors",
            value === o.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1 tabular-nums opacity-70"> {o.count}</span>}
        </button>
      ))}
    </div>
  )
}

/**
 * Phones in Stock with an Available / Sold / Both / Deleted switch. Starts on Available so sold phones stay out of the way,
 * and grouped by model and color so it is easy to see how many of each there are.
 */
export function PhoneStockView({ products }: { products: Product[] }) {
  const [view, setView] = React.useState<StatusView>("available")
  const [layout, setLayout] = React.useState<Layout>("grouped")
  const visible = React.useMemo(() => products.filter(p => inView(p, view)), [products, view])
  const options = OPTIONS.map(o => ({ ...o, count: products.filter(p => inView(p, o.value)).length }))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Switch label="Show phones" options={options} value={view} onChange={setView} />
        <Switch label="Layout" options={LAYOUTS} value={layout} onChange={setLayout} />
      </div>
      {layout === "grouped" ? <GroupedStock phones={visible} /> : <DataTable columns={columns} data={visible} />}
    </div>
  )
}
