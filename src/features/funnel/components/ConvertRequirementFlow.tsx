"use client"

import { useRef, useState } from "react"
import { LinkContactDialog } from "@/features/conversations/components/LinkContactDialog"
import type { LeadCardDto } from "../types"
import type { DropTarget } from "../utils/drop-target"
import { QuoteEditor } from "./quotes/QuoteEditor"

export interface PendingConversion {
    card: LeadCardDto
    target: DropTarget
}

interface ConvertRequirementFlowProps {
    /** Movimento para Convertido aguardando o requisito (cotação aberta). */
    pending: PendingConversion | null
    /** Cancelou: o card fica onde estava (nada otimista foi aplicado). */
    onCancel: () => void
    /** Requisito cumprido: conclui o movimento (o lead pode mudar ao unir leads no vínculo). */
    onReady: (leadId: string, target: DropTarget) => void
}

interface Linked {
    leadId: string
    clientId: string
}

/**
 * Requisitos da coluna destino ao soltar em Convertido: lead sem cliente abre primeiro o
 * "Vincular" (cotação é sempre de um cliente) e, com cliente, abre o editor de cotação. Salvou a
 * cotação → o movimento é concluído; cancelou → o card volta à coluna de origem.
 */
export function ConvertRequirementFlow({ pending, onCancel, onReady }: ConvertRequirementFlowProps) {
    // Mantém o último movimento para a animação de saída dos diálogos.
    const [last, setLast] = useState<PendingConversion | null>(pending)
    const [linked, setLinked] = useState<Linked | null>(null)
    const linkedRef = useRef(false)
    if (pending && pending !== last) {
        setLast(pending)
        setLinked(null)
    }

    const card = last?.card
    const clientId = linked?.clientId ?? card?.clientId ?? null
    const leadId = linked?.leadId ?? card?.id ?? null
    const step = pending ? (clientId ? "cotacao" : "vincular") : null

    return (
        <>
            {card?.contactId && !card.clientId && (
                <LinkContactDialog
                    open={step === "vincular"}
                    onOpenChange={(open) => {
                        if (open) return
                        // Fechou por ter vinculado: segue para a cotação; senão, cancelou.
                        if (linkedRef.current) linkedRef.current = false
                        else onCancel()
                    }}
                    contactId={card.contactId}
                    onLinked={(result) => {
                        linkedRef.current = true
                        setLinked({ leadId: result.leadId ?? card.id, clientId: result.clientId })
                    }}
                />
            )}
            {clientId && leadId && (
                <QuoteEditor
                    open={step === "cotacao"}
                    onOpenChange={(open) => !open && onCancel()}
                    leadId={leadId}
                    clientId={clientId}
                    description="Convertido exige uma cotação aberta. Salve a cotação para concluir a conversão; cancelar mantém o card onde estava."
                    onSaved={() => last && onReady(leadId, last.target)}
                />
            )}
        </>
    )
}
