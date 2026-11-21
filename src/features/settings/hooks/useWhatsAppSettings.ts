"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_NUMBER_EVENT } from "@/features/whatsapp/constants"
import type { ReadReceiptFormData, WhatsAppNumberFormData } from "@/features/whatsapp/numbers/schemas"
import type { WhatsAppNumberDto, WhatsAppNumberStateDto } from "@/features/whatsapp/numbers/types"
import { whatsAppTemplateKeys } from "./useWhatsAppTemplates"

export const whatsAppSettingsKeys = {
    all: (slug: string) => ["settings", slug, "whatsapp"] as const,
    number: (slug: string) => ["settings", slug, "whatsapp", "number"] as const,
}

const base = (slug: string) => `/${slug}/settings/whatsapp`

/** Número de WhatsApp da empresa (um por empresa), sem segredos; `null` quando ainda não há cadastro. */
export function useWhatsAppNumber() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppSettingsKeys.number(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<WhatsAppNumberStateDto>>(`${base(slug)}/number`)).data).number,
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Grava o número devolvido pela API no cache e refaz os templates (a WABA pode ter mudado). */
function useApplyNumber() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return (number: WhatsAppNumberDto | null, templatesChanged = true) => {
        queryClient.setQueryData(whatsAppSettingsKeys.number(slug), number)
        if (templatesChanged) void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) })
    }
}

/** Tempo real: outra pessoa (ou a Meta, por webhook) mudou o número → refaz a aba e os templates. */
export function useWhatsAppNumberRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [WHATSAPP_NUMBER_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: whatsAppSettingsKeys.number(slug) })
            void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) })
        },
    })
}

/** Cadastro ou troca do número (validado na Meta). Erros ficam com quem chama (campo, confirmação de troca). */
export function useSaveWhatsAppNumber() {
    const slug = useCompanySlug()
    const apply = useApplyNumber()
    return useMutation({
        mutationFn: async (data: WhatsAppNumberFormData) => unwrapApi((await api.put<ApiResponse<WhatsAppNumberStateDto>>(`${base(slug)}/number`, data)).data).number,
        onSuccess: (number) => apply(number),
    })
}

export function useRemoveWhatsAppNumber() {
    const slug = useCompanySlug()
    const apply = useApplyNumber()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.delete<ApiResponse<WhatsAppNumberStateDto>>(`${base(slug)}/number`)).data).number,
        onSuccess: () => {
            apply(null)
            toast.success("Número removido. O WhatsApp da empresa ficou sem configuração.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível remover o número.")),
    })
}

/** Relê na Meta o número de exibição, a situação, a qualidade e o limite. */
export function useRefreshWhatsAppNumber() {
    const slug = useCompanySlug()
    const apply = useApplyNumber()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<WhatsAppNumberStateDto>>(`${base(slug)}/number/refresh`)).data).number,
        onSuccess: (number) => {
            apply(number, false)
            toast.success("Dados do número atualizados com a Meta.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível consultar o número na Meta.")),
    })
}

/** Confirmação de leitura e "digitando" com resposta otimista e reversão em caso de falha. */
export function useSaveReadReceipt() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = whatsAppSettingsKeys.number(slug)
    return useMutation({
        mutationFn: async (data: ReadReceiptFormData) => unwrapApi((await api.put<ApiResponse<WhatsAppNumberStateDto>>(`${base(slug)}/read-receipt`, data)).data).number,
        onMutate: async (data) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<WhatsAppNumberDto | null>(key)
            if (previous) queryClient.setQueryData<WhatsAppNumberDto>(key, { ...previous, ...data })
            return { previous }
        },
        onError: (error, _data, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a confirmação de leitura."))
        },
        onSuccess: (number) => {
            queryClient.setQueryData(key, number)
            toast.success("Confirmação de leitura atualizada.")
        },
    })
}
