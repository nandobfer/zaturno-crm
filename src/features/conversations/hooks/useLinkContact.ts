"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { clientKeys, unwrapApi } from "@/features/clients/hooks/useClients"
import type { LinkContactInput } from "../schemas"
import { conversationKeys } from "./useConversations"

/**
 * Vincula um contato não identificado a um cliente existente ou recém-cadastrado (FR-044a).
 * A conversa e o histórico são preservados; o lead do contato passa ao cliente (ou é mesclado
 * no lead dele) e, com `converterEmLead`, vai para Lead.
 */
export interface LinkContactResult {
    clientId: string
    conversationId: string | null
    leadId: string | null
    leadMesclado: boolean
}

export function useLinkContact() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ contactId, body }: { contactId: string; body: LinkContactInput }) =>
            unwrapApi((await api.post<ApiResponse<LinkContactResult>>(`/${slug}/contacts/${contactId}/link`, body)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível vincular o contato")),
        onSuccess: (result, { body }) => {
            toast.success(
                result.leadMesclado
                    ? "Contato vinculado. O lead foi unido ao lead que o cliente já tinha no funil."
                    : body.converterEmLead
                      ? "Contato vinculado e convertido em lead"
                      : "Contato vinculado ao cliente",
            )
            void queryClient.invalidateQueries({ queryKey: conversationKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: ["funnel", slug] })
        },
    })
}
