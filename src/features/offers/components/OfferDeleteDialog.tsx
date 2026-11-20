"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Modal } from "@/components/zaturno/modal"
import { useDeleteOffer } from "../hooks/useOffers"
import type { OfferDto } from "../types"

interface OfferDeleteDialogProps {
    offer: OfferDto | null
    onOpenChange: (open: boolean) => void
    onDeleted?: () => void
}

/** Confirmação de exclusão. Oferta com campanha vinculada não sai (409): orienta desativar. */
export function OfferDeleteDialog({ offer, onOpenChange, onDeleted }: OfferDeleteDialogProps) {
    const remove = useDeleteOffer()
    // A última oferta segura o texto (e o tipo de diálogo) enquanto a saída anima.
    const [last, setLast] = useState(offer)
    if (offer && offer !== last) setLast(offer)
    const shown = offer ?? last
    const open = Boolean(offer)

    if (shown && shown.campanhasVinculadas.length > 0) {
        return (
            <Modal
                open={open}
                onOpenChange={onOpenChange}
                size="sm"
                title="Excluir oferta?"
                description={`“${shown.nome}” está vinculada a ${shown.campanhasVinculadas.map((campaign) => campaign.codigo).join(", ")} e não pode ser excluída. Desative-a para tirá-la de uso.`}
                footer={<Button onClick={() => onOpenChange(false)}>Fechar</Button>}
            />
        )
    }

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Excluir oferta?"
            description={`A oferta “${shown?.nome ?? ""}” será excluída permanentemente. As cotações já feitas mantêm os preços congelados.`}
            confirmLabel="Excluir oferta"
            errorMessage="Não foi possível excluir a oferta. Tente de novo."
            onConfirm={async () => {
                if (!shown) return
                await remove.mutateAsync(shown.id)
                onDeleted?.()
            }}
        />
    )
}
