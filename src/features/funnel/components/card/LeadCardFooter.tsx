"use client"

import { cn } from "@/lib/utils"
import type { LeadCardDto } from "../../types"
import { cardConversationStatus } from "../../utils/lead-card"
import { AssigneeSelect } from "../AssigneeSelect"
import { LeadChatButton } from "../LeadBadges"
import type { LeadCardActions } from "../LeadCard"
import { useLeadCardDisplay } from "./lead-card-display"

/** Rodapé do card: responsável à esquerda; última mensagem, janela de 24 h e conversa à direita. */
export function LeadCardFooter({ card, actions }: { card: LeadCardDto; actions?: LeadCardActions }) {
    const { now } = useLeadCardDisplay()
    const { janelaAberta, ultimaMensagem } = cardConversationStatus(card, now ?? new Date())
    return (
        <div className="flex items-center justify-between gap-1.5 border-t pt-2">
            <div className="min-w-0 flex-1">
                <AssigneeSelect
                    value={card.responsavelId}
                    valueLabel={card.responsavelNome}
                    members={actions?.members ?? []}
                    disabled={!actions?.canAssign}
                    onChange={(id, nome) => actions?.onAssign(id, nome)}
                    compact
                />
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
                {card.conversationId && (
                    <span
                        className="flex items-center gap-1 text-[10px] text-muted-foreground"
                        title={janelaAberta ? "Janela de 24 h aberta: dá para responder livremente." : "Janela de 24 h fechada: só template aprovado."}
                    >
                        <span
                            role="img"
                            aria-label={janelaAberta ? "Janela de 24 h aberta" : "Janela de 24 h fechada"}
                            data-janela={janelaAberta ? "aberta" : "fechada"}
                            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", janelaAberta ? "bg-emerald-500" : "bg-muted-foreground/40")}
                        />
                        {ultimaMensagem && <span className="whitespace-nowrap">{ultimaMensagem}</span>}
                    </span>
                )}
                <LeadChatButton conversationId={card.conversationId} onOpenChat={actions?.onOpenChat} />
            </div>
        </div>
    )
}
