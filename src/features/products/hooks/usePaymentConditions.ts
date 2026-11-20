"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { PAYMENT_CONDITIONS_EVENT } from "../constants"
import type { PaymentConditionInput, PaymentConditionUpdate } from "../payment-condition-schemas"
import type { PaymentConditionDto } from "../types"

export const paymentConditionKeys = {
    all: (slug: string) => ["payment-conditions", slug] as const,
}

const path = (slug: string) => `/${slug}/settings/payment-conditions`

/** Condições da empresa: base primeiro, ativas na ordem, arquivadas por último. */
export function usePaymentConditions(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: paymentConditionKeys.all(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<PaymentConditionDto[]>>(path(slug))).data),
        enabled: enabled && Boolean(slug),
        staleTime: 60_000,
        retry: false,
    })
}

function useRefresh() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return () => void queryClient.invalidateQueries({ queryKey: paymentConditionKeys.all(slug) })
}

/** Tempo real: outra pessoa criou, renomeou, arquivou ou reordenou uma condição. */
export function usePaymentConditionsRealtime() {
    const refresh = useRefresh()
    useCompanyRealtime({ [PAYMENT_CONDITIONS_EVENT]: refresh })
}

export function useCreatePaymentCondition() {
    const slug = useCompanySlug()
    const refresh = useRefresh()
    return useMutation({
        mutationFn: async (input: PaymentConditionInput) => unwrapApi((await api.post<ApiResponse<PaymentConditionDto>>(path(slug), input)).data),
        onSuccess: (condition) => {
            refresh()
            toast.success(`Condição "${condition.rotulo}" criada.`)
        },
    })
}

export function useUpdatePaymentCondition() {
    const slug = useCompanySlug()
    const refresh = useRefresh()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string; input: PaymentConditionUpdate }) => unwrapApi((await api.patch<ApiResponse<PaymentConditionDto>>(`${path(slug)}/${id}`, input)).data),
        onSuccess: () => refresh(),
    })
}

/** Arquivar/restaurar com toast (o formulário usa `useUpdatePaymentCondition` e mostra os erros no campo). */
export function useArchivePaymentCondition() {
    const update = useUpdatePaymentCondition()
    return useMutation({
        mutationFn: ({ condition, arquivado }: { condition: PaymentConditionDto; arquivado: boolean }) => update.mutateAsync({ id: condition.id, input: { arquivado } }),
        onSuccess: (condition, { arquivado }) => toast.success(arquivado ? `Condição "${condition.rotulo}" arquivada: os preços gravados continuam.` : `Condição "${condition.rotulo}" restaurada.`),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível alterar a condição.")),
    })
}

/** Reordenar com resposta otimista: a lista muda na hora e volta, com toast, se o servidor recusar. */
export function useReorderPaymentConditions() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = useRefresh()
    const key = paymentConditionKeys.all(slug)
    return useMutation({
        mutationFn: async (ids: string[]) => unwrapApi((await api.put<ApiResponse<PaymentConditionDto[]>>(`${path(slug)}/reorder`, { ids })).data),
        onMutate: async (ids) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<PaymentConditionDto[]>(key)
            if (previous) {
                const byId = new Map(previous.map((item) => [item.id, item]))
                const moved = ids.map((id) => byId.get(id)).filter((item): item is PaymentConditionDto => Boolean(item))
                queryClient.setQueryData<PaymentConditionDto[]>(key, [...previous.filter((item) => item.base), ...moved, ...previous.filter((item) => item.arquivado)])
            }
            return { previous }
        },
        onError: (error, _ids, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível reordenar as condições."))
        },
        onSettled: () => refresh(),
    })
}
