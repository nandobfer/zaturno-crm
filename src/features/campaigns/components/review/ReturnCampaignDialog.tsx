"use client"

import { CornerUpLeft } from "lucide-react"
import { Modal } from "@/components/zaturno/modal"
import { returnSchema } from "../../schemas"
import { CampaignNoteForm } from "./CampaignNoteForm"

interface ReturnCampaignDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    pending: boolean
    onConfirm: (observacao: string) => void
    /** Textos da alteração de campanha em andamento (#293); sem eles, os da devolução da campanha. */
    title?: string
    description?: string
}

/** Devolver para rascunho exige observação (≥ 5 caracteres) — mesmo schema da API. */
export function ReturnCampaignDialog({ open, onOpenChange, pending, onConfirm, title = "Devolver para rascunho", description = "Explique o que precisa ser ajustado. A observação fica registrada no histórico da aprovação." }: ReturnCampaignDialogProps) {
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon={CornerUpLeft}
            title={title}
            description={description}
        >
            {/* Monta a cada abertura: o texto começa vazio. */}
            {open && <CampaignNoteForm field="observacao" label="Observação" schema={returnSchema} pending={pending} confirmLabel="Devolver" onCancel={() => onOpenChange(false)} onConfirm={onConfirm} />}
        </Modal>
    )
}
