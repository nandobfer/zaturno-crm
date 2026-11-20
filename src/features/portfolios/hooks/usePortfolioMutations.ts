"use client"

import { useState } from "react"
import { useMutation, useQueryClient, type InfiniteData, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { ClientBolsaoResponse } from "@/features/clients/types"
import { conversationKeys } from "@/features/conversations/hooks/useConversations"
import { PORTFOLIO_BATCH_MAX } from "../constants"
import type { CoverageInput } from "../schemas"
import type { CoverageDto, PortfoliosClientsResponse, TransferPreviewDto } from "../types"
import { mergeTransferResults, transferSummary, type TransferResult } from "../utils/transfer-summary"
import { portfoliosKeys } from "./usePortfolios"

/** Mutações da tela Carteiras (issue #88), com resposta otimista onde o efeito é imediato. */

export const chunk = <T,>(items: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size))

type ClientsSnapshot = Array<[QueryKey, InfiniteData<PortfoliosClientsResponse> | InfiniteData<ClientBolsaoResponse> | undefined]>

/** Lista de clientes com o novo vendedor (e as listas do Bolsão sem os clientes atribuídos). */
async function applyOwner(queryClient: QueryClient, slug: string, ids: ReadonlySet<string>, owner: { id: string; nome: string | null }): Promise<ClientsSnapshot> {
    const clientsKey = portfoliosKeys.clientsAll(slug)
    const bolsaoKey = ["clients", slug, "bolsao"] as const
    await Promise.all([queryClient.cancelQueries({ queryKey: clientsKey }), queryClient.cancelQueries({ queryKey: bolsaoKey })])
    const lists = queryClient.getQueriesData<InfiniteData<PortfoliosClientsResponse>>({ queryKey: clientsKey })
    for (const [key, data] of lists) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<PortfoliosClientsResponse>>(key, {
            ...data,
            pages: data.pages.map((page) => ({ ...page, items: page.items.map((item) => (ids.has(item.id) ? { ...item, vendedorId: owner.id, vendedorNome: owner.nome, cobertura: null, voltaAoBolsaoEm: null, semVendaVoltaEm: null } : item)) })),
        })
    }
    const bolsao = queryClient.getQueriesData<InfiniteData<ClientBolsaoResponse>>({ queryKey: bolsaoKey })
    for (const [key, data] of bolsao) {
        if (!data) continue
        queryClient.setQueryData<InfiniteData<ClientBolsaoResponse>>(key, {
            ...data,
            pages: data.pages.map((page) => {
                const items = page.items.filter((item) => !ids.has(item.id))
                return { ...page, items, total: Math.max(0, page.total - (page.items.length - items.length)) }
            }),
        })
    }
    return [...lists, ...bolsao]
}

function refreshAll(queryClient: QueryClient, slug: string) {
    void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
    void queryClient.invalidateQueries({ queryKey: portfoliosKeys.all(slug) })
    void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
    void queryClient.invalidateQueries({ queryKey: conversationKeys.bolsaoCounts(slug) })
}

export function useTransferPreview() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (input: { clientIds: string[]; paraId: string }) => unwrapApi((await api.post<ApiResponse<TransferPreviewDto>>(`/${slug}/portfolios/transfer/preview`, input)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível preparar a transferência")),
    })
}

export interface TransferVariables {
    clientIds: string[]
    paraId: string
    paraNome: string | null
    /** Atender "Pedir mais clientes": os blocos vão para o pedido. */
    requestId?: string
}

/**
 * Transferir para… / Atribuir a… (e Atender um pedido): a seleção vai em blocos de
 * `PORTFOLIO_BATCH_MAX`, com progresso, e os resultados viram UM resumo. Resposta otimista: as linhas
 * trocam de vendedor (ou saem do Bolsão) na hora e voltam ao estado real se falhar.
 */
export function useTransferClients() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
    const mutation = useMutation({
        mutationFn: async ({ clientIds, paraId, requestId }: TransferVariables): Promise<TransferResult> => {
            const results: TransferResult[] = []
            let done = 0
            setProgress({ done, total: clientIds.length })
            for (const block of chunk(clientIds, PORTFOLIO_BATCH_MAX)) {
                try {
                    if (requestId) {
                        const body = unwrapApi((await api.post<ApiResponse<{ resultado: TransferResult }>>(`/${slug}/portfolio-requests/${requestId}/fulfill`, { clientIds: block })).data)
                        results.push(body.resultado)
                    } else {
                        results.push(unwrapApi((await api.post<ApiResponse<TransferResult>>(`/${slug}/portfolios/transfer`, { clientIds: block, paraId })).data))
                    }
                } catch {
                    results.push({ transferidos: 0, conversas: 0, ignorados: block.map((id) => ({ id, motivo: "erro" as const })) })
                }
                done += block.length
                setProgress({ done, total: clientIds.length })
            }
            return mergeTransferResults(results)
        },
        onMutate: ({ clientIds, paraId, paraNome }) => applyOwner(queryClient, slug, new Set(clientIds), { id: paraId, nome: paraNome }),
        onError: (error, _variables, snapshot) => {
            for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorMessage(error, "Não foi possível transferir os clientes"))
        },
        onSuccess: (result, { paraNome }) => {
            const summary = transferSummary(result, paraNome ?? "o vendedor")
            const description = summary.lines.length ? summary.lines.join("\n") : undefined
            if (!result.transferidos) toast.error(summary.title, { description })
            else if (result.ignorados.length) toast.warning(summary.title, { description })
            else toast.success(summary.title)
        },
        onSettled: () => {
            setProgress(null)
            refreshAll(queryClient, slug)
        },
    })
    return { ...mutation, progress }
}

export function useCreateCoverage() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: CoverageInput) => unwrapApi((await api.post<ApiResponse<CoverageDto>>(`/${slug}/portfolios/coverages`, input)).data),
        onSuccess: (coverage) => {
            queryClient.setQueryData<CoverageDto[]>(portfoliosKeys.coverages(slug), (current) => [...(current ?? []).filter((item) => item.id !== coverage.id), coverage].sort((a, b) => a.inicio.localeCompare(b.inicio)))
            toast.success(coverage.situacao === "ativa" ? `Cobertura iniciada: ${coverage.provisorioNome} cobre ${coverage.titularNome}` : `Cobertura agendada: ${coverage.provisorioNome} cobre ${coverage.titularNome}`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível criar a cobertura")),
        onSettled: () => refreshAll(queryClient, slug),
    })
}

/** "Encerrar cobertura" (ou cancelar a agendada): sai da lista na hora; em falha volta. */
export function useEndCoverage() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = portfoliosKeys.coverages(slug)
    return useMutation({
        mutationFn: async (coverage: CoverageDto) => api.post(`/${slug}/portfolios/coverages/${coverage.id}/end`),
        onMutate: async (coverage) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<CoverageDto[]>(key)
            queryClient.setQueryData<CoverageDto[]>(key, (current) => current?.filter((item) => item.id !== coverage.id))
            return { previous }
        },
        onError: (error, _coverage, context) => {
            queryClient.setQueryData(key, context?.previous)
            toast.error(apiErrorMessage(error, "Não foi possível encerrar a cobertura"))
        },
        onSuccess: (_data, coverage) => toast.success(coverage.situacao === "agendada" ? "Cobertura cancelada" : `Cobertura encerrada: os clientes voltaram a ${coverage.titularNome}`),
        onSettled: () => refreshAll(queryClient, slug),
    })
}
