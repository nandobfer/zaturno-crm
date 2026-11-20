"use client"

import { useMutation, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiErrorMessage } from "@/lib/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { PortfolioItemDto, PortfolioResponse } from "@/features/clients/types"
import type { CreatableStage } from "@/features/funnel/constants"
import { funnelKeys } from "@/features/funnel/hooks/useFunnel"
import { postLead } from "@/features/funnel/hooks/useFunnelMutations"
import { portfolioKeys } from "./usePortfolio"

type Snapshot = Array<[QueryKey, InfiniteData<PortfolioResponse> | undefined]>

/** Marca (ou desfaz) o lead de um cliente em todas as páginas da carteira em cache. */
export function withClientLead(data: InfiniteData<PortfolioResponse> | undefined, clientId: string, lead: PortfolioItemDto["lead"]) {
    if (!data) return data
    return { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((item) => (item.id === clientId ? { ...item, lead } : item)) })) }
}

export interface CreateClientLeadVariables {
    client: Pick<PortfolioItemDto, "id" | "razaoSocial">
    etapa: CreatableStage
}

/**
 * "Criar lead" da Minha carteira: o mesmo pedido do "+" do Funil (`POST /{slug}/leads`, cliente
 * da base). Resposta otimista: o menu do cliente passa a mostrar "Abrir lead" na hora; em falha,
 * volta para "Criar lead" e um toast explica o motivo (ex.: já está no funil).
 */
export function useCreateClientLead() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const listsKey = portfolioKeys.all(slug)
    return useMutation({
        mutationFn: ({ client, etapa }: CreateClientLeadVariables) => postLead(slug, { tipo: "cliente", etapa, clientId: client.id }),
        onMutate: async ({ client, etapa }) => {
            await queryClient.cancelQueries({ queryKey: listsKey })
            const snapshot: Snapshot = queryClient.getQueriesData<InfiniteData<PortfolioResponse>>({ queryKey: listsKey })
            for (const [key, data] of snapshot) queryClient.setQueryData(key, withClientLead(data, client.id, { id: `novo-${client.id}`, etapa }))
            return { snapshot }
        },
        onError: (error, _variables, context) => {
            for (const [key, data] of context?.snapshot ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorMessage(error, "Não foi possível criar o lead"))
        },
        onSuccess: (card, { client }) => {
            for (const [key, data] of queryClient.getQueriesData<InfiniteData<PortfolioResponse>>({ queryKey: listsKey })) {
                queryClient.setQueryData(key, withClientLead(data, client.id, { id: card.id, etapa: card.etapa }))
            }
            toast.success(`Lead criado: ${client.razaoSocial}`)
            void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
        },
    })
}
