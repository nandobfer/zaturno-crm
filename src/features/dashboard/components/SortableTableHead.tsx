"use client"

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { TableHead } from "@/components/crm/table"
import { cn } from "@/lib/utils"
import type { SortDirection } from "../hooks/useTableSort"

interface SortableTableHeadProps {
    label: string
    /** Direção quando esta coluna ordena a tabela; `null` = não ordena agora. */
    direction: SortDirection | null
    onSort: () => void
    align?: "left" | "right"
}

/** Cabeçalho que ordena a tabela ao clicar (anuncia a ordem por `aria-sort`). */
export function SortableTableHead({ label, direction, onSort, align = "left" }: SortableTableHeadProps) {
    const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown
    return (
        <TableHead className={cn(align === "right" && "text-right")} aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}>
            <button
                type="button"
                onClick={onSort}
                className={cn("inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", align === "right" && "flex-row-reverse", direction && "text-foreground")}
                aria-label={`Ordenar por ${label}`}
            >
                {label}
                <Icon className={cn("h-3 w-3", !direction && "opacity-40")} aria-hidden />
            </button>
        </TableHead>
    )
}
