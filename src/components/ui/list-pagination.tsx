"use client"

import { motion } from "framer-motion"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

/** Números de página exibidos: primeira, última e vizinhas da atual; `null` = reticências. */
export function pageWindow(page: number, totalPages: number, around = 1): Array<number | null> {
    if (totalPages <= 1) return [1]
    const pages = new Set<number>([1, totalPages])
    for (let current = page - around; current <= page + around; current++) if (current >= 1 && current <= totalPages) pages.add(current)
    const sorted = [...pages].sort((a, b) => a - b)
    const result: Array<number | null> = []
    sorted.forEach((value, index) => {
        const previous = sorted[index - 1]
        if (previous !== undefined && value - previous > 1) result.push(null)
        result.push(value)
    })
    return result
}

const number = (value: number) => value.toLocaleString("pt-BR")

/** "1–50 de 1.240". */
export function rangeLabel(page: number, pageSize: number, total: number): string {
    if (total === 0) return "0 de 0"
    const start = (page - 1) * pageSize + 1
    const end = Math.min(page * pageSize, total)
    return `${number(start)}–${number(end)} de ${number(total)}`
}

interface ListPaginationProps {
    page: number
    pageSize: number
    total: number
    onPageChange: (page: number) => void
    /** Escolha de itens por página (opcional). */
    pageSizes?: readonly number[]
    onPageSizeChange?: (pageSize: number) => void
    className?: string
}

/**
 * Rodapé de lista paginada no servidor: "1–50 de 1.240", Anterior, números de página (com
 * reticências), Próxima e, opcionalmente, itens por página. A página ativa desliza com o Framer Motion.
 */
export function ListPagination({ page, pageSize, total, onPageChange, pageSizes, onPageSizeChange, className }: ListPaginationProps) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize))
    return (
        <nav aria-label="Paginação" className={cn("flex flex-wrap items-center justify-between gap-3 border-t pt-4", className)}>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="tabular-nums" data-testid="pagination-range">
                    {rangeLabel(page, pageSize, total)}
                </span>
                {pageSizes && onPageSizeChange && (
                    <Select value={String(pageSize)} onValueChange={(value) => onPageSizeChange(Number(value))}>
                        <SelectTrigger aria-label="Itens por página" className="h-8 w-[130px] text-xs">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {pageSizes.map((size) => (
                                <SelectItem key={size} value={String(size)}>
                                    {size} por página
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>
                    <ChevronLeft className="h-4 w-4" aria-hidden /> Anterior
                </Button>
                {pageWindow(page, totalPages).map((value, index) =>
                    value === null ? (
                        <span key={`gap-${index}`} className="px-1 text-sm text-muted-foreground" aria-hidden>
                            …
                        </span>
                    ) : (
                        <button
                            key={value}
                            type="button"
                            onClick={() => onPageChange(value)}
                            aria-current={value === page ? "page" : undefined}
                            aria-label={`Página ${value}`}
                            className={cn("relative h-8 min-w-8 rounded-md px-2 text-sm tabular-nums transition-colors", value === page ? "text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
                        >
                            {value === page && <motion.span layoutId="list-pagination-active" className="absolute inset-0 rounded-md bg-primary" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                            <span className="relative">{number(value)}</span>
                        </button>
                    ),
                )}
                <Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}>
                    Próxima <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
            </div>
        </nav>
    )
}
