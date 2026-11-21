"use client"

import { useState } from "react"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import type { DispatchAction } from "../../utils/lifecycle"

const COPY: Record<Exclude<DispatchAction, "abort">, { title: string; description: string; confirm: string }> = {
    start: {
        title: "Iniciar o disparo agora?",
        description: "O envio começa já, sem esperar a data marcada, respeitando a janela diária e a velocidade.",
        confirm: "Iniciar agora",
    },
    pause: {
        title: "Pausar o disparo?",
        description: "Nenhum envio novo começa até você retomar. Os envios em andamento terminam.",
        confirm: "Pausar",
    },
    resume: {
        title: "Retomar o disparo?",
        description: "O envio volta para os destinatários pendentes. Se a pausa foi automática e o problema continuar, a campanha pausa de novo.",
        confirm: "Retomar",
    },
    complete: {
        title: "Concluir os envios agora?",
        description: "Os destinatários que ainda não receberam são cancelados. A campanha continua Ativa até a data fim do período (atendimento, negociação e metas); as mensagens já enviadas não voltam atrás.",
        confirm: "Concluir envios",
    },
}

interface DispatchConfirmDialogProps {
    action: Exclude<DispatchAction, "abort"> | null
    codigo: string
    onCancel: () => void
    onConfirm: (action: DispatchAction) => void
}

/** Confirmação explícita das ações de disparo (o aborto tem o próprio diálogo). */
export function DispatchConfirmDialog({ action, codigo, onCancel, onConfirm }: DispatchConfirmDialogProps) {
    // A última ação segura o texto enquanto a saída anima.
    const [last, setLast] = useState(action)
    if (action && action !== last) setLast(action)
    const copy = last ? COPY[last] : null
    return (
        <ConfirmDialog
            open={action !== null}
            onOpenChange={(open) => !open && onCancel()}
            appearance="primary"
            title={`${copy?.title ?? ""} (${codigo})`}
            description={copy?.description}
            confirmLabel={copy?.confirm ?? ""}
            onConfirm={() => {
                if (action) onConfirm(action)
            }}
        />
    )
}
