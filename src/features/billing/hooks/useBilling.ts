"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { companyPlanKeys } from "@/features/company-plan/hooks/company-plan-keys"
import type { BillingDataInput, PlanChangeInput, PlanCheckoutInput, SeatsCheckoutInput } from "../schemas"
import type { BillingDataDto, BillingStateDto, BillingSubscriptionDto, CheckoutReturnDto, CheckoutStartedDto } from "../types"

/** Cobrança da empresa da rota (ZC-23): assinatura, vagas e dados de cobrança. */
export function useBillingState(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyPlanKeys.billing(slug),
        enabled: enabled && Boolean(slug),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<BillingStateDto>>(`/${slug}/plan/subscription`)).data),
    })
}

/** Estado real do pagamento no retorno do checkout; consulta de novo enquanto está em processamento. */
export function useCheckoutReturn(intencaoId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyPlanKeys.checkoutReturn(slug, intencaoId ?? ""),
        enabled: Boolean(slug && intencaoId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CheckoutReturnDto>>(`/${slug}/plan/checkout/${intencaoId}`)).data),
        refetchInterval: (query) => (query.state.data?.status === "processando" ? 4000 : false),
    })
}

function useInvalidateBilling() {
    const queryClient = useQueryClient()
    return () => void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all })
}

/** Começa o checkout do plano. Os erros esperados (dados de cobrança, preço mudou, troca) são tratados pelo fluxo. */
export function usePlanCheckout() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (input: PlanCheckoutInput) => unwrapApi((await api.post<ApiResponse<CheckoutStartedDto>>(`/${slug}/plan/checkout`, input)).data),
    })
}

export function useSeatsCheckout() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (input: SeatsCheckoutInput) => unwrapApi((await api.post<ApiResponse<CheckoutStartedDto>>(`/${slug}/plan/seats`, input)).data),
    })
}

export function usePlanChange() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateBilling()
    return useMutation({
        mutationFn: async (input: PlanChangeInput) => unwrapApi((await api.post<ApiResponse<{ agendada: boolean }>>(`/${slug}/plan/subscription/change`, input)).data),
        onSuccess: () => {
            toast.success("Troca de plano agendada")
            invalidate()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível agendar a troca de plano")),
    })
}

type Patch = (sub: BillingSubscriptionDto) => BillingSubscriptionDto

/** Resposta otimista do agendar/desfazer, com reversão e toast na falha. */
function useOptimisticBilling<V>(mutationFn: (vars: V) => Promise<unknown>, patch: (vars: V, state: BillingStateDto) => BillingStateDto, messages: { ok: (vars: V) => string; error: string }) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = companyPlanKeys.billing(slug)
    return useMutation({
        mutationFn,
        onMutate: async (vars: V) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<BillingStateDto>(key)
            if (previous) queryClient.setQueryData(key, patch(vars, previous))
            return { previous }
        },
        onError: (error, _vars, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, messages.error))
        },
        onSuccess: (_data, vars) => toast.success(messages.ok(vars)),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all }),
    })
}

const scheduled: Patch = (sub) => ({ ...sub, cancelamentoAgendadoPara: sub.cancelamentoAgendadoPara ?? sub.periodoFim, podeDesfazer: true })
const kept: Patch = (sub) => ({ ...sub, cancelamentoAgendadoPara: null, podeDesfazer: false })

export function useSubscriptionCancel() {
    const slug = useCompanySlug()
    return useOptimisticBilling(
        async (agendar: boolean) => (agendar ? api.post(`/${slug}/plan/subscription/cancel`) : api.delete(`/${slug}/plan/subscription/cancel`)),
        (agendar, state) => ({
            ...state,
            assinatura: state.assinatura ? (agendar ? scheduled : kept)(state.assinatura) : null,
            vagas: state.vagas.map((block) => (agendar ? scheduled(block) : block.podeDesfazer ? kept(block) : block)),
        }),
        { ok: (agendar) => (agendar ? "Cancelamento da assinatura agendado" : "Assinatura mantida"), error: "Não foi possível alterar o cancelamento da assinatura" },
    )
}

export function useSeatsCancel() {
    const slug = useCompanySlug()
    return useOptimisticBilling(
        async ({ id, agendar }: { id: string; agendar: boolean }) => (agendar ? api.post(`/${slug}/plan/seats/${id}/cancel`) : api.delete(`/${slug}/plan/seats/${id}/cancel`)),
        ({ id, agendar }, state) => ({ ...state, vagas: state.vagas.map((block) => (block.id === id ? (agendar ? scheduled : kept)(block) : block)) }),
        { ok: ({ agendar }) => (agendar ? "Cancelamento das vagas agendado" : "Vagas mantidas"), error: "Não foi possível alterar o cancelamento das vagas" },
    )
}

export function useSaveBillingData() {
    const slug = useCompanySlug()
    const invalidate = useInvalidateBilling()
    return useMutation({
        mutationFn: async (input: BillingDataInput) => unwrapApi((await api.put<ApiResponse<BillingDataDto>>(`/${slug}/plan/billing`, input)).data),
        onSuccess: () => {
            toast.success("Dados de cobrança salvos")
            invalidate()
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar os dados de cobrança")),
    })
}

/** "Gerenciar pagamento": gera o link do portal no clique e abre numa aba nova. */
export function usePaymentPortal() {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (assinaturaId: string) => unwrapApi((await api.post<ApiResponse<{ url: string }>>(`/${slug}/plan/portal`, { assinaturaId })).data),
        onSuccess: ({ url }) => {
            window.open(url, "_blank", "noopener,noreferrer")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível abrir o portal de pagamento")),
    })
}
