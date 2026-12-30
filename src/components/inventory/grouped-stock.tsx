"use client"

import * as React from "react"
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table"
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Search } from "lucide-react"
import type { Product } from "@/lib/types"
import { groupPhones, isImeiMatch, phoneMatches, type PhoneGroup } from "@/lib/phone-groups"
import { columns } from "@/components/inventory/columns"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

// The group row already shows these, so the phones inside it don't repeat them
const SAME_IN_GROUP = ["select", "model", "storage", "color", "carrier"]
const phoneColumns = columns.filter(c => !SAME_IN_GROUP.includes(c.id ?? ("accessorKey" in c ? String(c.accessorKey) : "")))

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** Phones grouped by model, color and storage. Each group shows how many there are and opens to its IMEIs. */
export function GroupedStock({ phones }: { phones: Product[] }) {
  const [query, setQuery] = React.useState("")
  // Groups the user opened or closed by hand; the rest follow the search
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({})

  const matching = React.useMemo(() => phones.filter(p => phoneMatches(p, query)), [phones, query])
  const groups = React.useMemo(() => groupPhones(matching), [matching])
  // Searching an IMEI opens its group, so the phone is visible right away
  const isOpen = (g: PhoneGroup) => toggled[g.key] ?? g.phones.some(p => isImeiMatch(p, query))
  const allOpen = groups.length > 0 && groups.every(isOpen)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search phones"
            placeholder="Model, color, storage or IMEI"
            value={query}
            onChange={e => {
              setQuery(e.target.value)
              setToggled({})
            }}
            className="bg-card pl-9"
          />
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{plural(matching.length, "phone")}</span> in {plural(groups.length, "group")}
        </p>
        <Button
          variant="outline"
          className="ml-auto bg-card"
          disabled={groups.length === 0}
          onClick={() => setToggled(Object.fromEntries(groups.map(g => [g.key, !allOpen])))}
        >
          {allOpen ? <ChevronsDownUp className="mr-2 h-4 w-4" /> : <ChevronsUpDown className="mr-2 h-4 w-4" />}
          {allOpen ? "Close all" : "Open all"}
        </Button>
      </div>

      <div className="overflow-hidden rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead className="hidden md:table-cell">Color</TableHead>
              <TableHead className="hidden md:table-cell">Storage</TableHead>
              <TableHead className="hidden md:table-cell">Carrier</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Price</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map(g => (
              <GroupRows
                key={g.key}
                group={g}
                open={isOpen(g)}
                onToggle={() => setToggled(t => ({ ...t, [g.key]: !isOpen(g) }))}
              />
            ))}
            {groups.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  {query ? `No phones match “${query}”.` : "No phones here yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function GroupRows({ group: g, open, onToggle }: { group: PhoneGroup; open: boolean; onToggle: () => void }) {
  const id = React.useId()
  return (
    <>
      <TableRow className={cn("cursor-pointer", open && "bg-accent/40")} onClick={onToggle}>
        <TableCell>
          {/* The whole row is clickable; the button makes it work from the keyboard too */}
          <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} className="flex items-center gap-3 rounded text-left">
            <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
            <span>
              <span className="block font-medium">{g.model}</span>
              <span className="block text-sm text-muted-foreground">
                {g.brand}
                <span className="md:hidden">{[g.color, g.storage, g.carrier].filter(Boolean).map(v => ` · ${v}`).join("")}</span>
              </span>
            </span>
          </button>
        </TableCell>
        <TableCell className="hidden font-medium md:table-cell">{g.color || "—"}</TableCell>
        <TableCell className="hidden md:table-cell">{g.storage || "—"}</TableCell>
        <TableCell className="hidden md:table-cell">{g.carrier}</TableCell>
        <TableCell className="hidden whitespace-nowrap text-right tabular-nums sm:table-cell">
          {g.minPrice === g.maxPrice ? money.format(g.minPrice) : `${money.format(g.minPrice)} – ${money.format(g.maxPrice)}`}
        </TableCell>
        <TableCell className="text-right">
          <span className="text-lg font-semibold tabular-nums">{g.phones.length}</span>
          {g.available > 0 && g.sold > 0 && (
            <span className="block whitespace-nowrap text-xs text-muted-foreground">{g.available} available, {g.sold} sold</span>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow id={id} className="hover:bg-transparent">
          <TableCell colSpan={6} className="bg-muted/30 p-0 sm:pl-7">
            <PhoneList phones={g.phones} />
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

function PhoneList({ phones }: { phones: Product[] }) {
  const table = useReactTable({ data: phones, columns: phoneColumns, getCoreRowModel: getCoreRowModel(), getRowId: p => p.id })
  return (
    <Table>
      <TableHeader className="bg-transparent">
        {table.getHeaderGroups().map(hg => (
          <TableRow key={hg.id}>
            {hg.headers.map(h => (
              <TableHead key={h.id} className="h-9">{flexRender(h.column.columnDef.header, h.getContext())}</TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map(row => (
          <TableRow key={row.id}>
            {row.getVisibleCells().map(cell => (
              <TableCell key={cell.id} className="py-2">{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
