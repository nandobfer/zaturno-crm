"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_NUMBER_EVENT } from "@/features/whatsapp/constants"
import { whatsAppNumberOptionKeys } from "@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions"
import type { ReadReceiptFormData, WhatsAppNumberFormData } from "@/features/whatsapp/numbers/schemas"
import type { WhatsAppNumberDto, WhatsAppNumbersDto } from "@/features/whatsapp/numbers/types"
import { whatsAppTemplateKeys } from "./useWhatsAppTemplates"

export const whatsAppSettingsKeys = {
    all: (slug: string) => ["settings", slug, "whatsapp"] as const,
    numbers: (slug: string) => ["settings", slug, "whatsapp", "numbers"] as const,
}

const base = (slug: string) => `/${slug}/settings/whatsapp/numbers`
type NumberResponse = { number: WhatsAppNumberDto }

/** Ativos primeiro; dentro de cada grupo, a ordem que veio do servidor (a mesma regra do `orderedNumbers`). */
const sortNumbers = (numbers: WhatsAppNumberDto[]) => [...numbers].sort((a, b) => Number(b.ativo) - Number(a.ativo))

/** Números de WhatsApp da empresa (ZC-37), sem segredos; lista vazia quando ainda não há cadastro. */
export function useWhatsAppNumbers() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppSettingsKeys.numbers(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<WhatsAppNumbersDto>>(base(slug))).data).numbers,
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Troca (ou inclui/remove) um número no cache e refaz o que depende dele (templates, seletores de número). */
function useApplyNumber() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return (id: string, number: WhatsAppNumberDto | null, templatesChanged = true) => {
        queryClient.setQueryData<WhatsAppNumberDto[]>(whatsAppSettingsKeys.numbers(slug), (current = []) => {
            const others = current.filter((item) => item.id !== id)
            return sortNumbers(number ? (current.some((item) => item.id === id) ? current.map((item) => (item.id === id ? number : item)) : [...others, number]) : others)
        })
        void queryClient.invalidateQueries({ queryKey: whatsAppNumberOptionKeys.all(slug) })
        if (templatesChanged) void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) })
    }
}

/** Tempo real: outra pessoa (ou a Meta, por webhook) mudou um número → refaz a aba, os seletores e os templates. */
export function useWhatsAppNumberRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [WHATSAPP_NUMBER_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: whatsAppSettingsKeys.numbers(slug) })
            void queryClient.invalidateQueries({ queryKey: whatsAppNumberOptionKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) })
        },
    })
}

/** Cadastro (sem `numberId`) ou alteração de um número (validado na Meta). Erros ficam com quem chama (campo). */
export function useSaveWhatsAppNumber(numberId: string | null) {
    const slug = useCompanySlug()
    const apply = useApplyNumber()
    return useMutation({
        mutationFn: async (data: WhatsAppNumberFormData) =>
            unwrapApi((numberId ? await api.put<ApiResponse<NumberResponse>>(`${base(slug)}/${numberId}`, data) : await api.post<ApiResponse<NumberResponse>>(base(slug), data)).data).number,
        onSuccess: (number) => apply(number.id, number),
    })
}

export function useRemoveWhatsAppNumber() {
    const slug = useCompanySlug()
    const apply = useApplyNumber()
    return useMutation({
        mutationFn: async (number: WhatsAppNumberDto) => {
            await api.delete(`${base(slug)}/${number.id}`)
            return number
        },
        onSuccess: (number) => {
            apply(number.id, null)
            toast.success(`Número "${number.titulo}" removido.`)
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível remover o número.")),
    })
}

/** Interruptor "Ativo" com resposta otimista e reversão (animada pela lista) em caso de falha. */
export function useSetWhatsAppNumberActive() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const apply = useApplyNumber()
    const key = whatsAppSettingsKeys.numbers(slug)
    return useMutation({
        mutationFn: async ({ number, ativo }: { number: WhatsAppNumberDto; ativo: boolean }) =>
            unwrapApi((await api.put<ApiResponse<NumberResponse>>(`${base(slug)}/${number.id}/active`, { ativo })).data).number,
        onMutate: async ({ number, ativo }) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<WhatsAppNumberDto[]>(key)
            if (previous) queryClient.setQueryData<WhatsAppNumberDto[]>(key, sortNumbers(previous.map((item) => (item.id === number.id ? { ...item, ativo } : item))))
            return { previous }
        },
        onError: (error, _input, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível alterar o número."))
        },
        onSuccess: (number) => {
            apply(number.id, number)
            toast.success(number.ativo ? "Número ativado." : "Número desativado.")
        },
    })
}

/** Relê na Meta o número de exibição, a situação, a qualidade e o limite de um número. */
export function useRefreshWhatsAppNumber() {
    const slug = useCompanySlug()
    const apply = useApplyNumber()
    return useMutation({
        mutationFn: async (numberId: string) => unwrapApi((await api.post<ApiResponse<NumberResponse>>(`${base(slug)}/${numberId}/refresh`)).data).number,
        onSuccess: (number) => {
            apply(number.id, number, false)
            toast.success("Dados do número atualizados com a Meta.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível consultar o número na Meta.")),
    })
}

/** Confirmação de leitura e "digitando" de um número, com resposta otimista e reversão em caso de falha. */
export function useSaveReadReceipt(numberId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = whatsAppSettingsKeys.numbers(slug)
    return useMutation({
        mutationFn: async (data: ReadReceiptFormData) => unwrapApi((await api.put<ApiResponse<NumberResponse>>(`${base(slug)}/${numberId}/read-receipt`, data)).data).number,
        onMutate: async (data) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<WhatsAppNumberDto[]>(key)
            if (previous) queryClient.setQueryData<WhatsAppNumberDto[]>(key, previous.map((item) => (item.id === numberId ? { ...item, ...data } : item)))
            return { previous }
        },
        onError: (error, _data, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível salvar a confirmação de leitura."))
        },
        onSuccess: (number) => {
            queryClient.setQueryData<WhatsAppNumberDto[]>(key, (current = []) => current.map((item) => (item.id === number.id ? number : item)))
            toast.success("Confirmação de leitura atualizada.")
        },
    })
}
