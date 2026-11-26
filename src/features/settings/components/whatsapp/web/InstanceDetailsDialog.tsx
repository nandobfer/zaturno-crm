"use client"

import { motion } from "framer-motion"
import { Smartphone } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useWhatsAppWebInstanceAction } from "../../../hooks/useWhatsAppWebInstances"
import { HistorySyncSection } from "./HistorySyncSection"
import { InstanceLeadsSection, InstanceReadReceiptSection } from "./InstanceReadReceiptSection"
import { InstanceStateBadge } from "./InstanceStateBadge"
import { PhoneReplySection } from "./PhoneReplySection"
import { ConnectedProfile } from "./wizard/ConnectedProfile"
import { WebhookStatusRow } from "./wizard/WebhookStatusRow"

interface InstanceDetailsDialogProps {
    instance: WhatsAppWebInstanceDto | null
    /** `settings.whatsapp.edit` (R3): confirmação de leitura, digitando, resposta pelo celular, leads e sincronização. */
    canEdit: boolean
    available: boolean
    onClose: () => void
}

/**
 * Detalhes e opções da instância: perfil conectado, recebimento de mensagens (webhook), confirmação de leitura e
 * "digitando…", criação de leads, a regra de resposta pelo celular (R4) e a sincronização do histórico.
 */
export function InstanceDetailsDialog({ instance, canEdit, available, onClose }: InstanceDetailsDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(instance !== null)
    const action = useWhatsAppWebInstanceAction()
    if (!isVisible || !instance) return null
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[90vh] max-w-xl flex-col overflow-hidden rounded-2xl p-0">
                <motion.div {...panelProps} className="flex min-h-0 flex-col">
                    <DialogHeader className="shrink-0 border-b px-6 py-4">
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            <Smartphone className="h-5 w-5 text-primary" aria-hidden /> <span className="truncate">{instance.titulo}</span>
                            <InstanceStateBadge state={instance.state} className="ml-auto" />
                        </DialogTitle>
                        <DialogDescription>Instância de WhatsApp Web da empresa.</DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                        {instance.profile ? <ConnectedProfile profile={instance.profile} /> : <p className="text-sm text-muted-foreground">Nenhum celular conectado.</p>}
                        {instance.conflito && <p className="text-xs text-destructive">{instance.conflito}</p>}
                        <WebhookStatusRow
                            webhook={instance.webhook}
                            canRetry={canEdit && available}
                            retrying={action.isPending}
                            onRetry={() => action.mutate({ instance, action: "webhook" })}
                        />
                        <InstanceReadReceiptSection instance={instance} canEdit={canEdit} />
                        <InstanceLeadsSection instance={instance} canEdit={canEdit} />
                        <PhoneReplySection instance={instance} canEdit={canEdit} />
                        <HistorySyncSection instance={instance} canEdit={canEdit} available={available} />
                        {!canEdit && <p className="text-xs text-muted-foreground">Você pode ver, mas não alterar as opções desta instância.</p>}
                    </div>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
