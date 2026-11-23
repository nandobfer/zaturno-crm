"use client"

import { useCallback, useState } from "react"
import { toast } from "sonner"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import type { PublicPlanDto } from "@/features/plans/types"
import { BILLING_ERROR_CODES } from "../constants"
import type { BillingStateDto } from "../types"
import { subscribeIntentFor } from "../utils/subscribe-footer"
import { usePlanChange, usePlanCheckout } from "./useBilling"

/**
 * Fluxo de assinatura do app (ZC-23, §6): ciclo → (troca: confirmação) → dados de cobrança quando faltam → checkout →
 * redirecionamento. Os erros esperados do servidor reabrem a etapa certa: faltam dados de cobrança, o preço mudou (nova
 * confirmação com o preço novo) ou a empresa já assina no mesmo ciclo (confirmação de troca).
 */

export type Cycle = "mensal" | "anual"

export type SubscribeStep =
    | { kind: "idle" }
    | { kind: "ciclo"; plan: PublicPlanDto }
    | { kind: "dados"; plan: PublicPlanDto; ciclo: Cycle }
    | { kind: "preco"; plan: PublicPlanDto; ciclo: Cycle; precoCentavos: number; mensagem: string }
    | { kind: "troca_mesmo_ciclo"; plan: PublicPlanDto; ciclo: Cycle; vigenteEm: string | null }
    | { kind: "troca_ciclo"; plan: PublicPlanDto; ciclo: Cycle }

/** Redirecionamento para o checkout hospedado (isolado para os testes). */
export const navigation = {
    assign(url: string) {
        window.location.assign(url)
    },
}

export function useSubscribeFlow(billing: BillingStateDto | undefined) {
    const [step, setStep] = useState<SubscribeStep>({ kind: "idle" })
    const checkout = usePlanCheckout()
    const change = usePlanChange()

    const close = useCallback(() => setStep({ kind: "idle" }), [])
    /** Fecha só se a etapa ainda for esta (a ação confirmada pode ter aberto outra, como os dados de cobrança). */
    const closeIf = useCallback((kind: SubscribeStep["kind"]) => setStep((current) => (current.kind === kind ? { kind: "idle" } : current)), [])

    const runCheckout = useCallback(
        async (plan: PublicPlanDto, ciclo: Cycle, precoCentavos?: number) => {
            try {
                const result = await checkout.mutateAsync({ planoId: plan.id, ciclo, ...(precoCentavos !== undefined ? { precoCentavos } : {}) })
                navigation.assign(result.url)
            } catch (error) {
                const code = apiErrorCode(error)
                if (code === BILLING_ERROR_CODES.billingDataRequired) return setStep({ kind: "dados", plan, ciclo })
                if (code === BILLING_ERROR_CODES.priceChanged) {
                    const details = apiErrorDetails<{ precoCentavos: number }>(error)
                    if (details) return setStep({ kind: "preco", plan, ciclo, precoCentavos: details.precoCentavos, mensagem: apiErrorMessage(error) })
                }
                if (code === BILLING_ERROR_CODES.changeRequired) {
                    return setStep({ kind: "troca_mesmo_ciclo", plan, ciclo, vigenteEm: billing?.assinatura?.proximaCobranca ?? null })
                }
                setStep({ kind: "idle" })
                toast.error(apiErrorMessage(error, "Não foi possível iniciar o pagamento agora. Tente novamente em instantes."))
            }
        },
        [billing, checkout],
    )

    /** Ciclo escolhido: decide entre assinatura nova, troca no mesmo ciclo e troca de ciclo. */
    const chooseCycle = useCallback(
        (plan: PublicPlanDto, ciclo: Cycle) => {
            const intent = subscribeIntentFor(billing?.assinatura ?? null, ciclo)
            if (intent === "trocar_mesmo_ciclo") return setStep({ kind: "troca_mesmo_ciclo", plan, ciclo, vigenteEm: billing?.assinatura?.proximaCobranca ?? null })
            if (intent === "trocar_ciclo") return setStep({ kind: "troca_ciclo", plan, ciclo })
            if (!billing?.dadosCobranca) return setStep({ kind: "dados", plan, ciclo })
            void runCheckout(plan, ciclo)
        },
        [billing, runCheckout],
    )

    const confirmSameCycleChange = useCallback(
        async (plan: PublicPlanDto) => {
            await change.mutateAsync({ planoId: plan.id })
            setStep({ kind: "idle" })
        },
        [change],
    )

    return {
        step,
        pending: checkout.isPending,
        start: (plan: PublicPlanDto) => setStep({ kind: "ciclo", plan }),
        close,
        closeIf,
        chooseCycle,
        /** Dados de cobrança salvos (ou preço/troca de ciclo confirmados): segue para o checkout. */
        continueCheckout: (plan: PublicPlanDto, ciclo: Cycle, precoCentavos?: number) => runCheckout(plan, ciclo, precoCentavos),
        confirmSameCycleChange,
    }
}
