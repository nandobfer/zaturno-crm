"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { usePaymentsRealtime, usePaymentsStatus } from "@/features/billing/hooks/usePaymentsAdmin"
import { cardMotion } from "@nandobfer/integracoes/react"
import { PaymentsEventsList } from "./PaymentsEventsList"
import { PaymentsPermissionsHint } from "./PaymentsPermissionsHint"
import { PaymentsWebhookBlock } from "./PaymentsWebhookBlock"

/**
 * Integração "Pagamentos" (ZC-23): webhook do gateway no modo em uso, as permissões da chave e os eventos recebidos.
 * Gateway, modo e as duas chaves ficam nos cards genéricos e no rodapé único da página.
 */
export function PaymentsSettingsCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.pagamentos.view")
    const canEdit = can("integrations.pagamentos.edit")
    const status = usePaymentsStatus(allowed)
    usePaymentsRealtime(allowed)
    if (!allowed) return null
    return (
        <>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
                <Card title="Webhook" description="Endereço que o gateway chama quando uma assinatura é contratada, renovada, trocada ou cancelada.">
                    <AnimatePresence mode="wait" initial={false}>
                        {status.isLoading ? (
                            <motion.div key="loading">
                                <Skeleton shape="rect" height="8rem" />
                            </motion.div>
                        ) : status.isError || !status.data ? (
                            <motion.div key="error">
                                <ErrorState title="Não foi possível carregar o webhook" description={apiErrorMessage(status.error, "Tente novamente.")} onRetry={() => void status.refetch()} />
                            </motion.div>
                        ) : (
                            <motion.div key="ok" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="flex flex-col gap-300">
                                <PaymentsWebhookBlock status={status.data} canEdit={canEdit} />
                                <PaymentsPermissionsHint permissions={status.data.permissoes} />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </Card>
            </motion.div>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.1 }}>
                <Card title="Eventos recebidos" description="Os últimos 50 eventos do gateway. Os que falharam podem ser reprocessados.">
                    <PaymentsEventsList canEdit={canEdit} />
                </Card>
            </motion.div>
        </>
    )
}
