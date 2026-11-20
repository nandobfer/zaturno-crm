"use client"

import { useMemo, useState } from "react"
import type { ClientDocumentDto } from "../types"
import { effectiveFilters, filterGroups, groupVersions, paginate, summarizeHistory, visibleHistory, type HistoryFilterContext, type HistoryFilters } from "../utils/client-history"

/**
 * Estado derivado da aba "Cotações e propostas": tira as canceladas quando a configuração efetiva
 * está desligada, normaliza os filtros da URL, calcula os cards (cliente inteiro), agrupa as versões,
 * filtra e pagina (25 por página). Controla também quais grupos de versões estão abertos: cada
 * linha pode ser aberta/fechada; "Expandir todas as versões" abre todas (não fica salvo).
 */
export function useClientHistoryView(data: ClientDocumentDto[] | undefined, filters: HistoryFilters, page: number, context: HistoryFilterContext) {
    const { exibirCanceladas } = context
    const { cotacoes, propostas } = context.tipos
    const items = useMemo(() => visibleHistory(data ?? [], exibirCanceladas), [data, exibirCanceladas])
    const active = useMemo(() => effectiveFilters(filters, { exibirCanceladas, tipos: { cotacoes, propostas } }), [filters, exibirCanceladas, cotacoes, propostas])
    const groups = useMemo(() => groupVersions(items), [items])
    const filtered = useMemo(() => filterGroups(groups, active), [groups, active])
    const pageData = useMemo(() => paginate(filtered, page), [filtered, page])
    const summary = useMemo(() => summarizeHistory(items, { exibirCanceladas }), [items, exibirCanceladas])

    const [expandAll, setExpandAll] = useState(false)
    const [overrides, setOverrides] = useState<Record<string, boolean>>({})
    const hasVersions = useMemo(() => groups.some((group) => group.anteriores.length > 0), [groups])
    const isExpanded = (key: string, autoExpand: boolean) => overrides[key] ?? (expandAll || autoExpand)

    return {
        total: data?.length ?? 0,
        items,
        active,
        summary,
        filtered,
        page: pageData,
        hasVersions,
        expandAll,
        isExpanded,
        toggle: (key: string, autoExpand: boolean) => setOverrides((current) => ({ ...current, [key]: !isExpanded(key, autoExpand) })),
        toggleAll: () => {
            setExpandAll((current) => !current)
            setOverrides({})
        },
    }
}
