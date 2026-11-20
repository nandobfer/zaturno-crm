"use client"

import { useCallback, useRef, useState } from "react"

export type SelectionState = boolean | "mixed"

/**
 * Seleção da visão Lista (padrão `useTaskSelection` do Opex): marcar linhas (Shift marca o
 * intervalo), marcar a página pelo cabeçalho e "Selecionar todos os N do filtro". Muda o filtro ou
 * a ordenação (`resetKey`) → a seleção zera. Não é salva no navegador.
 */
export function useLeadSelection(resetKey: string) {
    const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set())
    const [allFilter, setAllFilter] = useState(false)
    const [lastKey, setLastKey] = useState(resetKey)
    const anchor = useRef<string | null>(null)
    if (lastKey !== resetKey) {
        setLastKey(resetKey)
        setIds(new Set())
        setAllFilter(false)
    }

    const toggle = useCallback((id: string, options: { shift?: boolean; ordered?: readonly string[] } = {}) => {
        const previousAnchor = anchor.current
        setAllFilter(false)
        setIds((prev) => {
            const next = new Set(prev)
            const checked = !prev.has(id)
            const from = previousAnchor && options.shift && options.ordered ? options.ordered.indexOf(previousAnchor) : -1
            const to = options.ordered ? options.ordered.indexOf(id) : -1
            const range = from !== -1 && to !== -1 ? options.ordered!.slice(Math.min(from, to), Math.max(from, to) + 1) : [id]
            for (const item of range) {
                if (checked) next.add(item)
                else next.delete(item)
            }
            return next
        })
        anchor.current = id
    }, [])

    const setMany = useCallback((pageIds: readonly string[], checked: boolean) => {
        setAllFilter(false)
        setIds((prev) => {
            const next = new Set(prev)
            for (const id of pageIds) {
                if (checked) next.add(id)
                else next.delete(id)
            }
            return next
        })
    }, [])

    const selectAllFilter = useCallback(() => setAllFilter(true), [])

    const clear = useCallback(() => {
        anchor.current = null
        setAllFilter(false)
        setIds(new Set())
    }, [])

    const isSelected = useCallback((id: string) => allFilter || ids.has(id), [allFilter, ids])

    const stateOf = useCallback(
        (pageIds: readonly string[]): SelectionState => {
            if (allFilter && pageIds.length) return true
            let count = 0
            for (const id of pageIds) if (ids.has(id)) count++
            return count === 0 ? false : count === pageIds.length ? true : "mixed"
        },
        [allFilter, ids],
    )

    return { ids, allFilter, toggle, setMany, selectAllFilter, clear, isSelected, stateOf, count: (total: number) => (allFilter ? total : ids.size) }
}

export type LeadSelectionState = ReturnType<typeof useLeadSelection>
