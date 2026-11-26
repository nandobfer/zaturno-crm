"use client"

import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"

export type ConfirmableAction = "reiniciar" | "desconectar" | "excluir" | "desativar"

const COPY: Record<ConfirmableAction, { title: string; description: string; confirm: string; destructive: boolean }> = {
    reiniciar: {
        title: "Reiniciar a instância?",
        description: "A conexão com o WhatsApp é refeita. Mensagens que chegarem durante o reinício são entregues quando ela voltar.",
        confirm: "Reiniciar",
        destructive: false,
    },
    desconectar: {
        title: "Desconectar o celular?",
        description: "O WhatsApp deste celular sai do CRM. As conversas continuam no Atendimento, mas sem resposta até conectar de novo.",
        confirm: "Desconectar",
        destructive: true,
    },
    excluir: {
        title: "Excluir a instância?",
        description: "A instância sai dos seletores e o celular é desconectado. As conversas antigas continuam visíveis, só para leitura. Esta ação não pode ser desfeita.",
        confirm: "Excluir",
        destructive: true,
    },
    desativar: {
        title: "Desativar a instância?",
        description: "Ela deixa de enviar e receber mensagens e libera a vaga do plano. As conversas dela continuam visíveis, mas sem resposta.",
        confirm: "Desativar",
        destructive: true,
    },
}

interface ConfirmInstanceActionDialogProps {
    action: ConfirmableAction | null
    instance: WhatsAppWebInstanceDto | null
    pending?: boolean
    onCancel: () => void
    onConfirm: () => void
}

/** Confirmação explícita das ações críticas da instância (reiniciar, desconectar, excluir e desativar). */
export function ConfirmInstanceActionDialog({ action, instance, pending, onCancel, onConfirm }: ConfirmInstanceActionDialogProps) {
    const copy = action ? COPY[action] : null
    return (
        <ConfirmDialog
            open={Boolean(action && instance)}
            onOpenChange={(open) => !open && onCancel()}
            title={copy?.title ?? "Confirmar ação"}
            description={copy?.description}
            items={instance ? [instance.titulo] : undefined}
            confirmLabel={copy?.confirm ?? "Confirmar"}
            variant={copy?.destructive ? "destructive" : "default"}
            pending={pending}
            onConfirm={onConfirm}
        />
    )
}
