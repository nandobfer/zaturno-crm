"use client"

import { useMemo } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useActiveCustomFields } from "@/features/custom-fields/hooks/useCustomFields"
import { unclosedParamsIssue } from "@/features/unclosed-quotes/utils/unclosed-params"
import { CUSTOM_COLUMN_PREFIX, isCustomColumn, sanitizeVisibleColumns, type TableColumnKey } from "../utils/lead-table"
import { useFunnelTable, type FunnelFilters } from "./useFunnel"
import { useFunnelColumns, useFunnelPageSize } from "./useFunnelPreferences"

/** Estado da visão Lista: campos do cliente, colunas visíveis (guardadas), itens por página e a página atual. */
export function useFunnelList(filters: FunnelFilters, enabled: boolean) {
    const slug = useCompanySlug()
    const fieldsQuery = useActiveCustomFields("clientes", enabled)
    const fields = useMemo(() => fieldsQuery.data ?? [], [fieldsQuery.data])
    const [stored, setStored] = useFunnelColumns(slug)
    const columns = useMemo(() => sanitizeVisibleColumns(stored, fields.map((def) => def.chave)), [stored, fields])
    const [pageSize, setPageSize] = useFunnelPageSize()
    const campos = useMemo(() => columns.filter(isCustomColumn).map((key) => key.slice(CUSTOM_COLUMN_PREFIX.length)), [columns])
    // Recortes de "Não fechada" incompletos ou inválidos: a API recusaria (400), então a Lista espera e diz o motivo.
    const unclosedIssue = filters.cotacao === "nao_fechada" ? unclosedParamsIssue(filters) : null
    const table = useFunnelTable(filters, pageSize, campos, enabled && !unclosedIssue, columns.includes("cotacaoNaoFechada"))
    return { fields, columns, setColumns: (next: TableColumnKey[]) => setStored(next), pageSize, setPageSize, table, unclosedIssue }
}

export type FunnelListState = ReturnType<typeof useFunnelList>
