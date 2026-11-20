"use client"

import { useMemo, useState } from "react"

export type SortDirection = "asc" | "desc"
export type SortValue = number | string | null | undefined

/** Compara dois valores; vazio ("—") fica sempre no fim, em qualquer direção. */
export function compareSortValues(a: SortValue, b: SortValue, direction: SortDirection): number {
    const emptyA = a === null || a === undefined
    const emptyB = b === null || b === undefined
    if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1
    const result = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR")
    return direction === "asc" ? result : -result
}

/**
 * Ordenação de tabela por coluna (`accessors` deve ser estável, ex.: constante do módulo): o 1º clique ordena do maior para o menor (texto: A→Z), o 2º
 * inverte. Sem coluna escolhida, mantém a ordem recebida.
 */
export function useTableSort<T, K extends string>(rows: readonly T[], accessors: Record<K, (row: T) => SortValue>, textColumns: readonly K[] = []) {
    const [sort, setSort] = useState<{ column: K; direction: SortDirection } | null>(null)
    const sorted = useMemo(() => {
        if (!sort) return rows
        const get = accessors[sort.column]
        return [...rows].sort((a, b) => compareSortValues(get(a), get(b), sort.direction))
    }, [rows, sort, accessors])
    const toggle = (column: K) =>
        setSort((current) => {
            const first: SortDirection = textColumns.includes(column) ? "asc" : "desc"
            if (!current || current.column !== column) return { column, direction: first }
            return { column, direction: current.direction === "asc" ? "desc" : "asc" }
        })
    return { rows: sorted, sort, toggle }
}
