"use client"

import { useCallback, useState } from "react"
import { toast } from "sonner"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { BILLING_ERROR_CODES } from "../constants"
import { useSeatsCheckout } from "./useBilling"
import { navigation } from "./useSubscribeFlow"

export type SeatsStep = { kind: "idle" } | { kind: "dados"; quantidade: number } | { kind: "preco"; quantidade: number; precoCentavos: number; mensagem: string }

/** Compra de um bloco de vagas (ZC-23, §7.2): dados de cobrança quando faltam, preço mudou e redirecionamento. */
export function useSeatsPurchase(precoCentavos: number) {
    const [step, setStep] = useState<SeatsStep>({ kind: "idle" })
    const checkout = useSeatsCheckout()

    const buy = useCallback(
        async (quantidade: number, preco = precoCentavos) => {
            try {
                const result = await checkout.mutateAsync({ quantidade, precoCentavos: preco })
                navigation.assign(result.url)
            } catch (error) {
                const code = apiErrorCode(error)
                if (code === BILLING_ERROR_CODES.billingDataRequired) return setStep({ kind: "dados", quantidade })
                if (code === BILLING_ERROR_CODES.priceChanged) {
                    const details = apiErrorDetails<{ precoCentavos: number }>(error)
                    if (details) return setStep({ kind: "preco", quantidade, precoCentavos: details.precoCentavos, mensagem: apiErrorMessage(error) })
                }
                setStep({ kind: "idle" })
                toast.error(apiErrorMessage(error, "Não foi possível iniciar o pagamento agora. Tente novamente em instantes."))
            }
        },
        [checkout, precoCentavos],
    )

    return {
        step,
        pending: checkout.isPending,
        buy,
        closeIf: (kind: SeatsStep["kind"]) => setStep((current) => (current.kind === kind ? { kind: "idle" } : current)),
    }
}
