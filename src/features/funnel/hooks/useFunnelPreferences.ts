"use client"

import { useStoredPreference } from "@/hooks/useStoredPreference"
import { DEFAULT_TABLE_PAGE_SIZE, DEFAULT_VISIBLE_COLUMNS, TABLE_PAGE_SIZES, type TablePageSize } from "../utils/lead-table"

/**
 * Preferências do funil lembradas neste navegador: visão (Kanban na primeira vez),
 * colunas da lista (por empresa, porque os campos personalizados são da empresa), itens por página
 * e etapas ocultas do kanban (ZC-29, por empresa).
 */

export type FunnelViewMode = "kanban" | "lista"

const parseView = (raw: string): FunnelViewMode => (raw === "lista" ? "lista" : "kanban")

export function useFunnelView() {
    return useStoredPreference<FunnelViewMode>("crm:funil:visao", "kanban", parseView)
}

const parseColumns = (raw: string): string[] | null => {
    try {
        const value: unknown = JSON.parse(raw)
        return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : null
    } catch {
        return null
    }
}
const serializeColumns = (value: readonly string[]) => JSON.stringify(value)

/** Colunas escolhidas (cruas: a tela limpa com `sanitizeVisibleColumns` e os campos da empresa). */
export function useFunnelColumns(slug: string) {
    return useStoredPreference<readonly string[]>(`crm:funil:colunas:${slug}`, DEFAULT_VISIBLE_COLUMNS, parseColumns, serializeColumns)
}

const parsePageSize = (raw: string): TablePageSize | null => {
    const value = Number(raw)
    return (TABLE_PAGE_SIZES as readonly number[]).includes(value) ? (value as TablePageSize) : null
}

export function useFunnelPageSize() {
    return useStoredPreference<TablePageSize>("crm:funil:por-pagina", DEFAULT_TABLE_PAGE_SIZE, parsePageSize)
}

/**
 * Etapas OCULTAS do kanban (ZC-29), por empresa. Guarda o que está oculto, e não o que aparece: uma
 * coluna criada depois entra visível. Reordenar com etapas ocultas usa `mergeVisibleOrder`.
 */
export function useFunnelStageVisibility(slug: string) {
    return useStoredPreference<readonly string[]>(`crm:funil:etapas:${slug}`, [], parseColumns, serializeColumns)
}
