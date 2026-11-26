"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"

/**
 * Nova conversa pelo WhatsApp Web (ZC-47): sem template — o servidor abre (ou cria) a conversa do contato na instância
 * escolhida, com quem inicia como responsável, e a tela abre a conversa para o texto livre.
 */
export function useOpenWebConversation(onOpened: (conversationId: string) => void) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: { contactId: string; numberId: string }) =>
            unwrapApi((await api.post<ApiResponse<{ conversationId: string }>>(`/${slug}/contacts/${input.contactId}/conversation/open`, { whatsappNumberId: input.numberId })).data),
        onSuccess: ({ conversationId }) => {
            void queryClient.invalidateQueries({ queryKey: ["conversations", slug] })
            onOpened(conversationId)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível abrir a conversa. Tente novamente.")),
    })
}
