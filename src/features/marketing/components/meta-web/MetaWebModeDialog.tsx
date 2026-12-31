"use client"

import { toast } from "sonner"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { META_WEB_SHARING_NOTICE } from "../../conversions/destinations/meta-web/constants"
import type { MetaWebConnectionDto } from "../../conversions/destinations/meta-web/types"
import { useMetaWebMode } from "../../hooks/useMetaWeb"

const COPY = {
    activate: { title: (nome: string) => `Ativar a transmissão de ${nome}?`, description: `Os resultados a partir de agora serão enviados à Meta; os anteriores, não. ${META_WEB_SHARING_NOTICE}`, confirm: "Ativar transmissão", done: "Transmissão ativada" },
    pause: { title: (nome: string) => `Pausar ${nome}?`, description: "Nenhum resultado novo será enviado à Meta. O histórico continua disponível.", confirm: "Pausar", done: "Transmissão pausada" },
    revoke: {
        title: (nome: string) => `Revogar ${nome}?`,
        description: "O CRM apaga a credencial e encerra o vínculo, sem volta. O histórico continua disponível. O token segue válido na Meta: invalide-o também no Gerenciador de Negócios.",
        confirm: "Revogar vínculo",
        done: "Vínculo revogado",
    },
} as const

interface MetaWebModeDialogProps {
    connection: MetaWebConnectionDto
    acao: keyof typeof COPY
    onClose: () => void
}

export function MetaWebModeDialog({ connection, acao, onClose }: MetaWebModeDialogProps) {
    const mode = useMetaWebMode()
    const copy = COPY[acao]
    return (
        <ConfirmDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={copy.title(connection.nome)}
            description={copy.description}
            confirmLabel={copy.confirm}
            appearance={acao === "activate" ? "primary" : "danger"}
            errorMessage="Não foi possível alterar. Feche, confira a situação do vínculo e tente de novo."
            onConfirm={async () => {
                await mode.mutateAsync({ id: connection.id, revisao: connection.revisao, acao })
                toast.success(copy.done)
                onClose()
            }}
        />
    )
}
