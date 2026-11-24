"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_NUMBER_EVENT } from "@/features/whatsapp/constants"
import { SALES_SETTINGS_EVENT, type DocumentSendingInput } from "../schemas"
import type { DocumentSendingDto } from "../types"

export const documentSendingKeys = { all: (slug: string) => ["settings", slug, "document-sending"] as const }

const endpoint = (slug: string) => `/${slug}/settings/document-sending`

/** Envio de propostas e cotações pelo WhatsApp (Configurações › Vendas, ZC-37); refeito quando um número muda. */
export function useDocumentSending() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: documentSendingKeys.all(slug) })
    useCompanyRealtime({ [SALES_SETTINGS_EVENT]: refresh, [WHATSAPP_NUMBER_EVENT]: refresh })
    return useQuery({
        queryKey: documentSendingKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<DocumentSendingDto>>(endpoint(slug))).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Grava com resposta otimista e reversão se falhar. */
export function useSaveDocumentSending() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = documentSendingKeys.all(slug)
    return useMutation({
        mutationFn: async (input: DocumentSendingInput) => unwrapApi((await api.put<ApiResponse<DocumentSendingDto>>(endpoint(slug), input)).data),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<DocumentSendingDto>(key)
            if (previous) queryClient.setQueryData<DocumentSendingDto>(key, { ...previous, ...input })
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar o envio de propostas e cotações."))
        },
        onSuccess: (settings) => {
            queryClient.setQueryData(key, settings)
            toast.success("Envio de propostas e cotações atualizado.")
        },
    })
}
