"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { endOfDay, parse, startOfDay } from "date-fns"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { AuditLogPage } from "../types"
import type { AuditLogFiltersValues } from "../utils/audit-filters"

export const AUDIT_PAGE_SIZE = 10

function day(value: string) {
    return parse(value, "yyyy-MM-dd", new Date())
}

/** Parâmetros da API a partir dos filtros da URL (datas inteiras do dia no fuso local). */
export function auditLogParams(filters: AuditLogFiltersValues, page: number): URLSearchParams {
    const params = new URLSearchParams({ page: String(page), limit: String(AUDIT_PAGE_SIZE) })
    if (filters.de) params.set("de", startOfDay(day(filters.de)).toISOString())
    if (filters.ate) params.set("ate", endOfDay(day(filters.ate)).toISOString())
    if (filters.usuarios.length) params.set("usuarios", filters.usuarios.join(","))
    if (filters.acoes.length) params.set("acao", filters.acoes.join(","))
    if (filters.entidades.length) params.set("entidade", filters.entidades.join(","))
    if (filters.empresas.length) params.set("empresa", filters.empresas.join(","))
    return params
}

export function useAuditLogs(filters: AuditLogFiltersValues, page: number) {
    const params = auditLogParams(filters, page).toString()
    return useQuery({
        queryKey: ["audit-logs", params],
        queryFn: async () => {
            const { data } = await api.get<ApiResponse<AuditLogPage>>(`/audit-logs?${params}`)
            if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
            return data.data
        },
        placeholderData: keepPreviousData,
    })
}
