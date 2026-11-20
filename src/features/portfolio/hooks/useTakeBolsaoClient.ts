"use client"

import { useMutation, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { ClientBolsaoResponse } from "@/features/clients/types"
import { conversationKeys } from "@/features/conversations/hooks/useConversations"

type Snapshot = Array<[QueryKey, InfiniteData<ClientBolsaoResponse> | undefined]>

/** Tira o cliente das listas do Bolsão em cache (a saída é animada pela lista) e desconta do total. */
export function withoutBolsaoClient(data: InfiniteData<ClientBolsaoResponse> | undefined, clientId: string) {
    if (!data) return data
    return {
        ...data,
        pages: data.pages.map((page) => {
            const items = page.items.filter((item) => item.id !== clientId)
            return { ...page, items, total: Math.max(0, page.total - (page.items.length - items.length)) }
        }),
    }
}

export const ALREADY_TAKEN_MESSAGE = "Outro vendedor assumiu este cliente."

/**
 * "Assumir" do Bolsão da Minha carteira: assume a conversa esperando (o mesmo `POST .../take` do
 * Atendimento, que já torna a pessoa vendedora do cliente) e abre a conversa no Atendimento.
 * Resposta otimista: o cliente sai da lista na hora; em falha volta, com o motivo no toast.
 */
export function useTakeBolsaoClient() {
    const slug = useCompanySlug()
    const router = useRouter()
    const queryClient = useQueryClient()
    const bolsaoKey = ["clients", slug, "bolsao"] as const
    return useMutation({
        mutationFn: async ({ conversationId }: { clientId: string; conversationId: string }) => api.post(`/${slug}/conversations/${conversationId}/take`),
        onMutate: async ({ clientId }) => {
            await queryClient.cancelQueries({ queryKey: bolsaoKey })
            const snapshot: Snapshot = queryClient.getQueriesData<InfiniteData<ClientBolsaoResponse>>({ queryKey: bolsaoKey })
            for (const [key, data] of snapshot) queryClient.setQueryData(key, withoutBolsaoClient(data, clientId))
            return { snapshot }
        },
        onError: (error, _variables, context) => {
            for (const [key, data] of context?.snapshot ?? []) queryClient.setQueryData(key, data)
            toast.error(apiErrorCode(error) === "ALREADY_TAKEN" ? ALREADY_TAKEN_MESSAGE : apiErrorMessage(error, "Não foi possível assumir o cliente"))
        },
        onSuccess: (_data, { conversationId }) => {
            toast.success("Cliente assumido")
            router.push(`/${slug}/atendimento?conversa=${conversationId}`)
        },
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: ["clients", slug] })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.lists(slug) })
            void queryClient.invalidateQueries({ queryKey: conversationKeys.bolsaoCounts(slug) })
        },
    })
}
