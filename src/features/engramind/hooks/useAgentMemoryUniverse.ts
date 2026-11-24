"use client"

import { useMemo } from "react"
import axios from "axios"
import { useQuery } from "@tanstack/react-query"
import { EngramindError } from "@engramind/client"
import type { ChannelLabel, EngramindDataSource, RelatedMap } from "@engramind/client/react"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { labelsFromRecord } from "../display/channel-labels"

/** Erro do axios (resposta `ApiResponse` do CRM) → `EngramindError` da lib (mensagem e código pt-BR). */
export function toLibError(error: unknown): unknown {
    if (!axios.isAxiosError(error)) return error
    const status = error.response?.status ?? 0
    const details = (error.response?.data as { details?: unknown } | undefined)?.details
    const retryAfter = Number(error.response?.headers?.["retry-after"])
    return new EngramindError(status, apiErrorMessage(error, "Não foi possível falar com as memórias do agente."), apiErrorCode(error) ?? `HTTP_${status}`, details, Number.isFinite(retryAfter) ? retryAfter : null)
}

function unwrap<T>(body: ApiResponse<T>): T {
    if (!body.success) throw new Error(body.error ?? "Resposta inválida das memórias do agente.")
    return body.data as T
}

/**
 * Fonte de dados da lib pelo proxy do escopo (`/api/<escopo>/agent-memory/...`), com o axios do projeto (a
 * simulação "visualizar como", os termos e o limite do plano passam pelos interceptadores dele).
 */
export function agentMemorySource(basePath: string): EngramindDataSource {
    return {
        async request<T>(method: "get" | "post" | "put" | "patch" | "delete", path: string, options: { params?: Record<string, unknown>; body?: unknown } = {}) {
            const url = `${basePath}/${path}`
            try {
                const response =
                    method === "get" ? await api.get<ApiResponse<T>>(url, { params: options.params }) : method === "delete" ? await api.delete<ApiResponse<T>>(url) : await api[method]<ApiResponse<T>>(url, options.body ?? {})
                return unwrap(response.data)
            } catch (error) {
                throw toLibError(error)
            }
        },
    }
}

/** Similares ainda calculando no servidor: a tela pede de novo a cada 4 s até completar. */
export const RELATED_POLL_MS = 4_000
export const relatedRefetchInterval = (data: { pending?: boolean } | undefined): number | false => (data?.pending ? RELATED_POLL_MS : false)

export const agentMemoryKeys = {
    labels: ["engramind", "labels"] as const,
    related: ["engramind", "related-memories"] as const,
}

/** Rótulos legíveis dos canais do escopo (montados no servidor, com os nomes do banco; nunca ids). */
export function useAgentMemoryLabels(source: EngramindDataSource) {
    const query = useQuery({
        queryKey: agentMemoryKeys.labels,
        queryFn: () => source.request<Record<string, ChannelLabel>>("get", "labels"),
        staleTime: 5 * 60_000,
    })
    const labels = useMemo(() => labelsFromRecord(query.data), [query.data])
    return { ...query, labels }
}

/**
 * Similares das memórias do escopo (arestas e agrupamento do universo): o servidor calcula aos poucos e responde
 * `pending` enquanto falta; a tela pede de novo até completar. Falha não quebra o universo (desenha sem arestas).
 */
export function useAgentMemoryRelated(source: EngramindDataSource, enabled: boolean) {
    const query = useQuery({
        queryKey: agentMemoryKeys.related,
        queryFn: () => source.request<{ related: Record<string, { id: string; score: number }[]>; pending: boolean }>("get", "related-memories"),
        enabled,
        staleTime: 5 * 60_000,
        retry: 1,
        refetchInterval: (current) => relatedRefetchInterval(current.state.data),
    })
    const map = useMemo<RelatedMap | undefined>(() => (query.data ? new Map(Object.entries(query.data.related)) : undefined), [query.data])
    return { ...query, map }
}
