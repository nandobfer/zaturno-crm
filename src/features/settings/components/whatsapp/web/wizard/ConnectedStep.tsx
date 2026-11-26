"use client"

import { motion, useReducedMotion } from "framer-motion"
import { CheckCircle2 } from "lucide-react"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useWhatsAppWebInstanceAction } from "../../../../hooks/useWhatsAppWebInstances"
import { ConnectedProfile } from "./ConnectedProfile"
import { WebhookStatusRow } from "./WebhookStatusRow"

/** Etapa 4: celular conectado — o perfil (foto, nome e número) e o recebimento de mensagens; o rodapé tem "Concluir". */
export function ConnectedStep({ instance }: { instance: WhatsAppWebInstanceDto }) {
    const reduceMotion = useReducedMotion()
    const action = useWhatsAppWebInstanceAction()
    return (
        <div className="space-y-4">
            <motion.div
                initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 320, damping: 20 }}
                className="flex items-center gap-2 text-success"
                data-testid="instance-connected"
            >
                <CheckCircle2 className="h-6 w-6" aria-hidden />
                <span className="text-sm font-semibold">Celular conectado</span>
            </motion.div>
            {instance.profile && <ConnectedProfile profile={instance.profile} />}
            <WebhookStatusRow webhook={instance.webhook} canRetry retrying={action.isPending} onRetry={() => action.mutate({ instance, action: "webhook" })} />
        </div>
    )
}
