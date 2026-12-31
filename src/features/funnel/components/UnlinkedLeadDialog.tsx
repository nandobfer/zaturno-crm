"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Link2, MessageSquare, UserX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { dialogPanelMotion } from "@/features/cadastros/motion/dialog-panel-motion"
import { formatPhone } from "@/features/clients/utils/phone"
import { LinkContactDialog } from "@/features/conversations/components/LinkContactDialog"
import { HistorySection } from "@/features/clients/components/profile/HistorySection"
import { JourneySection } from "@/features/marketing/components/journey/JourneySection"
import { useFunnelBoard } from "../hooks/useFunnelBoard"
import type { LeadCardDto } from "../types"

interface UnlinkedLeadDialogProps {
    card: LeadCardDto | null
    onClose: () => void
    canLink: boolean
    onOpenChat: (conversationId: string) => void
    /** Depois de vincular: abre a ficha do cliente. */
    onLinked: (clientId: string) => void
}

/**
 * Lead SEM cliente (número desconhecido ou lead temporário). A ficha do funil é por cliente,
 * então aqui o usuário vê o contato e o histórico e vincula ou cadastra o cliente — só vincular
 * (mantém a etapa) ou vincular e converter em lead.
 */
export function UnlinkedLeadDialog({ card, onClose, canLink, onOpenChat, onLinked }: UnlinkedLeadDialogProps) {
    const [linking, setLinking] = useState(false)
    const open = card !== null
    const { labelOf } = useFunnelBoard()

    return (
        <>
            <Dialog open={open && !linking} onOpenChange={(value) => !value && onClose()}>
                <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto p-0">
                    {card && (
                        <motion.div {...dialogPanelMotion} className="space-y-4 p-6">
                            <DialogHeader>
                                <DialogTitle className="flex min-w-0 items-center gap-2">
                                    <UserX className="h-5 w-5 shrink-0 text-warning" aria-hidden />
                                    <span className="min-w-0 wrap-anywhere">{card.razaoSocial}</span>
                                </DialogTitle>
                                <DialogDescription>Lead sem cliente cadastrado, em {labelOf(card.etapa)}. Vincule ou cadastre o cliente para cotar e ver a ficha completa.</DialogDescription>
                            </DialogHeader>
                            <dl className="grid grid-cols-2 gap-3 rounded-xl border p-4 text-sm">
                                <div>
                                    <dt className="text-xs text-muted-foreground">WhatsApp</dt>
                                    <dd className="font-mono">{card.celular ? formatPhone(card.celular) : "—"}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted-foreground">Responsável</dt>
                                    <dd>{card.responsavelNome ?? "Sem responsável"}</dd>
                                </div>
                            </dl>
                            <JourneySection leadId={card.id} contacts={card.contactId ? [{ id: card.contactId, nome: card.razaoSocial }] : []} />
                            <HistorySection leadId={card.id} />
                            <div className="flex flex-wrap justify-end gap-2">
                                {card.conversationId && (
                                    <Button type="button" variant="outline" onClick={() => onOpenChat(card.conversationId!)}>
                                        <MessageSquare aria-hidden /> Abrir conversa
                                    </Button>
                                )}
                                {canLink && card.contactId && (
                                    <Button type="button" onClick={() => setLinking(true)}>
                                        <Link2 aria-hidden /> Vincular ou cadastrar cliente
                                    </Button>
                                )}
                            </div>
                        </motion.div>
                    )}
                </DialogContent>
            </Dialog>
            {card?.contactId && (
                <LinkContactDialog
                    open={open && linking}
                    onOpenChange={(value) => {
                        if (!value) setLinking(false)
                    }}
                    contactId={card.contactId}
                    onLinked={(result) => {
                        setLinking(false)
                        onClose()
                        onLinked(result.clientId)
                    }}
                />
            )}
        </>
    )
}
