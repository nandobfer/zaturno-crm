"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { usePaymentPortal, useSubscriptionCancel } from "../hooks/useBilling"
import type { BillingStateDto, BillingSubscriptionDto } from "../types"
import { formatBillingDate } from "../utils/format"

interface SubscriptionActionsProps {
    billing: BillingStateDto
    subscription: BillingSubscriptionDto
    planName: string
}

/** Texto da confirmação de "Cancelar assinatura" (§8.5). */
export function cancelSubscriptionText(planName: string, date: string, withSeats: boolean): string {
    const base = `Sua assinatura não será renovada. Você continua no plano ${planName} até ${date} e depois passa para o plano padrão.`
    return withSeats ? `${base} As vagas adicionais também serão encerradas nessa data.` : base
}

/** "Cancelar assinatura" / "Manter assinatura" e "Gerenciar pagamento" no card do plano (ZC-23, §8.5 e §8.6). */
export function SubscriptionActions({ billing, subscription, planName }: SubscriptionActionsProps) {
    const [confirming, setConfirming] = useState(false)
    const cancel = useSubscriptionCancel()
    const portal = usePaymentPortal()
    const renewing = subscription.estado === "ativa" || subscription.estado === "em_retentativa"
    const scheduled = Boolean(subscription.cancelamentoAgendadoPara)
    if (!billing.disponivel) return null
    return (
        <>
            {renewing && !scheduled && (
                <Button appearance="subtle" onClick={() => setConfirming(true)}>
                    Cancelar assinatura
                </Button>
            )}
            {renewing && scheduled && subscription.podeDesfazer && (
                <Button isLoading={cancel.isPending} onClick={() => cancel.mutate(false)}>
                    Manter assinatura
                </Button>
            )}
            {subscription.estado !== "encerrada" && (
                <Button appearance="subtle" isLoading={portal.isPending} onClick={() => portal.mutate(subscription.id)}>
                    Gerenciar pagamento
                </Button>
            )}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Cancelar a assinatura?"
                description={cancelSubscriptionText(planName, formatBillingDate(subscription.periodoFim), billing.vagas.some((block) => !block.cancelamentoAgendadoPara))}
                confirmLabel="Cancelar assinatura"
                cancelLabel="Voltar"
                onConfirm={() => cancel.mutateAsync(true).then(() => undefined)}
            />
        </>
    )
}
