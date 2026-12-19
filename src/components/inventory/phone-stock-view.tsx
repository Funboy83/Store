"use client"

import * as React from "react"
import { Search, X } from "lucide-react"
import type { Product } from "@/lib/types"
import { DataTable } from "@/components/inventory/data-table"
import { columns } from "@/components/inventory/columns"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type StatusView = "in-stock" | "sold" | "all"
type ConditionView = "all" | "new" | "used"

/** A phone counts as new when its condition is exactly "New"; anything else (Used, Like New, Refurbished...) is used. */
export function isNewPhone(p: Pick<Product, "condition">) {
  return (p.condition || "").trim().toLowerCase() === "new"
}

function searchText(p: Product) {
  return [
    p.brand, p.model, p.storage, p.color, p.carrier, p.grade, p.condition, p.imei,
    p.supplierName, p.receiptNumber, p.soldTo, p.soldInvoiceNumber,
    ...Object.values(p.customFields || {}),
  ].filter(Boolean).join(" ").toLowerCase()
}

/**
 * Every typed word must appear somewhere in the phone's details, in any order:
 * "iphone 18 pro max", "18 promax 256", "black unlocked" all work.
 */
function matches(text: string, compact: string, words: string[]) {
  return words.every(w => text.includes(w) || compact.includes(w))
}

function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; count: number }[]
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-10 items-center rounded-md border bg-card p-1">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 rounded px-3 text-sm font-medium transition-colors",
            value === o.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label} <span className="ml-1 tabular-nums opacity-70">{o.count}</span>
        </button>
      ))}
    </div>
  )
}

export function PhoneStockView({ products }: { products: Product[] }) {
  const [search, setSearch] = React.useState("")
  const [status, setStatus] = React.useState<StatusView>("in-stock")
  const [condition, setCondition] = React.useState<ConditionView>("all")

  const indexed = React.useMemo(
    () => products.map(p => {
      const text = searchText(p)
      return { p, text, compact: text.replace(/\s+/g, "") }
    }),
    [products]
  )

  const words = React.useMemo(() => search.toLowerCase().split(/\s+/).filter(Boolean), [search])

  // Phones matching the search; the status and condition counts are based on this
  const searched = React.useMemo(
    () => (words.length ? indexed.filter(i => matches(i.text, i.compact, words)) : indexed).map(i => i.p),
    [indexed, words]
  )

  const byStatus = (p: Product, s: StatusView) =>
    s === "all" ? true : s === "sold" ? p.status === "Sold" : p.status === "Available"
  const byCondition = (p: Product, c: ConditionView) =>
    c === "all" ? true : c === "new" ? isNewPhone(p) : !isNewPhone(p)

  const visible = React.useMemo(
    () => searched.filter(p => byStatus(p, status) && byCondition(p, condition)),
    [searched, status, condition]
  )

  // Model names to suggest while typing, e.g. "Apple iPhone 18 Pro Max" and "Apple iPhone 18 Pro Max 256GB",
  // with how many phones each has in the current stock / condition view
  const suggestions = React.useMemo(() => {
    if (!words.length) return []
    const groups = new Map<string, number>()
    for (const p of products) {
      if (!byStatus(p, status) || !byCondition(p, condition)) continue
      const model = [p.brand, p.model].filter(Boolean).join(" ")
      const names = [model, [model, p.storage].filter(Boolean).join(" ")]
      for (const name of new Set(names)) groups.set(name, (groups.get(name) || 0) + 1)
    }
    return [...groups.entries()]
      .filter(([name]) => {
        const text = name.toLowerCase()
        return matches(text, text.replace(/\s+/g, ""), words) && text !== search.trim().toLowerCase()
      })
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }))
  }, [products, words, search, status, condition])

  const [open, setOpen] = React.useState(false)
  const [active, setActive] = React.useState(-1)
  React.useEffect(() => setActive(-1), [search])

  const pick = (name: string) => {
    setSearch(name)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) {
      if (e.key === "ArrowDown") setOpen(true)
      return
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(i => (i + 1) % suggestions.length) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(i => (i <= 0 ? suggestions.length - 1 : i - 1)) }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(suggestions[active].name) }
    else if (e.key === "Escape") setOpen(false)
  }

  const statusOptions = (["in-stock", "sold", "all"] as StatusView[]).map(s => ({
    value: s,
    label: s === "in-stock" ? "In stock" : s === "sold" ? "Sold" : "All",
    count: searched.filter(p => byStatus(p, s) && byCondition(p, condition)).length,
  }))
  const conditionOptions = (["all", "new", "used"] as ConditionView[]).map(c => ({
    value: c,
    label: c === "all" ? "New + used" : c === "new" ? "New" : "Used",
    count: searched.filter(p => byStatus(p, status) && byCondition(p, c)).length,
  }))

  // The sold column only matters when sold phones are on screen
  const tableColumns = React.useMemo(
    () => (status === "in-stock" ? columns.filter(c => c.id !== "sold") : columns),
    [status]
  )

  const statusWord = status === "in-stock" ? " in stock" : status === "sold" ? " sold" : ""
  const conditionWord = condition === "new" ? "new " : condition === "used" ? "used " : ""

  return (
    <DataTable
      columns={tableColumns}
      data={visible}
      toolbar={
        <>
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search model, IMEI, color… e.g. iphone 18 pro max"
              value={search}
              onChange={e => { setSearch(e.target.value); setOpen(true) }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKeyDown}
              className="bg-card pl-9 pr-9"
              aria-label="Search phones"
              role="combobox"
              aria-expanded={open && suggestions.length > 0}
              aria-controls="phone-search-suggestions"
              aria-autocomplete="list"
              autoComplete="off"
            />
            {open && suggestions.length > 0 && (
              <ul
                id="phone-search-suggestions"
                role="listbox"
                className="absolute left-0 right-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-md border bg-popover p-1 shadow-lg"
              >
                {suggestions.map((sug, i) => (
                  <li
                    key={sug.name}
                    role="option"
                    aria-selected={i === active}
                    // mousedown so the pick lands before the input's blur closes the list
                    onMouseDown={e => { e.preventDefault(); pick(sug.name) }}
                    onMouseEnter={() => setActive(i)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-2 text-sm",
                      i === active ? "bg-accent text-accent-foreground" : ""
                    )}
                  >
                    <span className="truncate">{sug.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{sug.count}</span>
                  </li>
                ))}
              </ul>
            )}
            {search && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <Segmented label="Stock status" value={status} onChange={setStatus} options={statusOptions} />
          <Segmented label="Condition" value={condition} onChange={setCondition} options={conditionOptions} />
          <p className="order-last w-full text-sm text-muted-foreground" aria-live="polite">
            <span className="font-semibold text-foreground tabular-nums">{visible.length}</span>{" "}
            {conditionWord}{visible.length === 1 ? "phone" : "phones"}{statusWord}
            {search.trim() && <> matching “{search.trim()}”</>}
          </p>
        </>
      }
    />
  )
}
