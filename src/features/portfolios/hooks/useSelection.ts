"use client"

import { useCallback, useMemo, useState } from "react"

/**
 * Seleção de linhas da tela Carteiras (issue #88): marcar um a um, "todos os carregados" e "todos do
 * filtro" (`replace` com os ids do servidor). O estado do cabeçalho é parcial (`"mixed"`) quando só
 * parte dos carregados está marcada.
 */
export function useSelection(loadedIds: readonly string[]) {
    const [selected, setSelected] = useState<Set<string>>(() => new Set())
    const toggle = useCallback((id: string) => setSelected((current) => {
        const next = new Set(current)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
    }), [])
    const loadedSelected = loadedIds.filter((id) => selected.has(id)).length
    const allState: boolean | "mixed" = loadedIds.length > 0 && loadedSelected === loadedIds.length ? true : loadedSelected > 0 ? "mixed" : false
    const toggleAll = useCallback(() => setSelected((current) => {
        const everyLoaded = loadedIds.length > 0 && loadedIds.every((id) => current.has(id))
        const next = new Set(current)
        for (const id of loadedIds) {
            if (everyLoaded) next.delete(id)
            else next.add(id)
        }
        return next
    }), [loadedIds])
    const replace = useCallback((ids: readonly string[]) => setSelected(new Set(ids)), [])
    const clear = useCallback(() => setSelected(new Set()), [])
    const ids = useMemo(() => [...selected], [selected])
    return { selected, ids, count: selected.size, toggle, toggleAll, allState, replace, clear }
}
