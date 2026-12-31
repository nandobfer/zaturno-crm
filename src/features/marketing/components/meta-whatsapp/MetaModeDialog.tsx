"use client"

import { toast } from "sonner"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { META_SHARING_NOTICE } from "../../conversions/destinations/meta-whatsapp/constants"
import type { MetaConnectionDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useMetaMode } from "../../hooks/useMetaWhatsApp"

export function MetaModeDialog({ connection, onClose }: { connection: MetaConnectionDto; onClose: () => void }) {
    const mode = useMetaMode()
    const pausing = connection.modo === "transmissao"
    return (
        <ConfirmDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={pausing ? `Pausar ${connection.nome}?` : `Ativar a transmissão de ${connection.nome}?`}
            description={pausing ? "Nenhum resultado novo será enviado à Meta. O histórico continua disponível." : `Os resultados comprovados a partir de agora serão enviados à Meta; os anteriores, não. ${META_SHARING_NOTICE}`}
            confirmLabel={pausing ? "Pausar" : "Ativar transmissão"}
            appearance={pausing ? "danger" : "primary"}
            errorMessage="Não foi possível alterar. Feche, confira a situação do vínculo e tente de novo."
            onConfirm={async () => {
                await mode.mutateAsync({ id: connection.id, revisao: connection.revisao, acao: pausing ? "pause" : "activate" })
                toast.success(pausing ? "Transmissão pausada" : "Transmissão ativada")
                onClose()
            }}
        />
    )
}
