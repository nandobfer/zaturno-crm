"use client"

import { useCallback } from "react"
import type { z } from "zod"
import { useLeadSelection } from "@/features/funnel/hooks/useLeadSelection"
import type { ClientExportFormat, clientListFiltersSchema } from "../schemas"
import type { ClientListFilters } from "./useClients"
import { useClientExport } from "./useClientExport"

type ClientListFiltersBody = z.input<typeof clientListFiltersSchema>

/** Filtros da tela → corpo da exportação (vazios omitidos; o servidor valida e refaz no escopo). */
export function exportFiltersBody(filters: ClientListFilters): ClientListFiltersBody {
    const body: Record<string, string | string[]> = {}
    for (const [key, value] of Object.entries(filters)) {
        if (Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.trim() !== "") body[key] = value
    }
    return body as ClientListFiltersBody
}

/**
 * Seleção e exportação da lista de clientes (GO-DEV-873): com linhas marcadas, exporta só elas; com
 * "todos do filtro" ou sem seleção, todos os do filtro. Mudar o filtro zera a seleção. Sem
 * `clients.export`, devolve `null` (sem caixas de seleção nem botão).
 */
export function useClientListExport(filters: ClientListFilters, total: number, enabled: boolean) {
    const selection = useLeadSelection(JSON.stringify(filters))
    const mutation = useClientExport()
    const hasSelection = selection.allFilter || selection.ids.size > 0
    const { mutate } = mutation
    const { allFilter, ids } = selection
    const run = useCallback(
        (formato: ClientExportFormat) =>
            mutate({ formato, selecao: !allFilter && ids.size > 0 ? { tipo: "ids", ids: [...ids] } : { tipo: "filtro", filtros: exportFiltersBody(filters) } }),
        [mutate, allFilter, ids, filters],
    )
    if (!enabled) return null
    return { selection, hasSelection, count: hasSelection ? selection.count(total) : total, pending: mutation.isPending, run }
}
