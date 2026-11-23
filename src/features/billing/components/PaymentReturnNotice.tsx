"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { BILLING_MESSAGES } from "../constants"
import { useCheckoutReturn } from "../hooks/useBilling"
import { navigation } from "../hooks/useSubscribeFlow"

const fade = { initial: { opacity: 0, y: -6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/**
 * Retorno do checkout (`?pagamento=retorno&intencao=…`, ZC-23 §6.9): acompanha o estado real (tempo real + nova consulta)
 * até "Assinatura ativada". Nunca ativa nada. Voltou sem pagar: "Pagamento não concluído." com "Tentar de novo".
 */
export function PaymentReturnNotice({ intencaoId, onDismiss }: { intencaoId: string; onDismiss: () => void }) {
    const query = useCheckoutReturn(intencaoId)
    const status = query.data?.status ?? "processando"
    const activated = query.data?.tipo === "vagas" ? "Vagas adicionais ativadas" : BILLING_MESSAGES.paymentActivated
    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div key={status} {...fade} data-testid="payment-return" data-status={status}>
                {status === "ativada" ? (
                    <Alert appearance="success" title={activated} onDismiss={onDismiss} isAnnounced />
                ) : status === "nao_concluido" ? (
                    <Alert
                        appearance="warning"
                        title={BILLING_MESSAGES.paymentNotCompleted}
                        onDismiss={onDismiss}
                        isAnnounced
                        actions={
                            query.data?.url ? (
                                <Button appearance="link" onClick={() => navigation.assign(query.data!.url!)}>
                                    Tentar de novo
                                </Button>
                            ) : undefined
                        }
                    />
                ) : status === "falha" ? (
                    <Alert appearance="danger" title="Não foi possível acompanhar este pagamento." onDismiss={onDismiss} />
                ) : (
                    <Alert appearance="information" title={BILLING_MESSAGES.paymentProcessing} isAnnounced>
                        Assim que o pagamento for confirmado, o plano é atualizado aqui.
                    </Alert>
                )}
            </motion.div>
        </AnimatePresence>
    )
}
