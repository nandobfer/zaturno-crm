"use client"

import { useState } from "react"
import { OctagonX } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Modal, ModalClose } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"

export const ABORT_CONFIRMATION = "ABORTAR"

interface AbortCampaignDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    codigo: string
    onConfirm: () => void
}

/** Confirmação de aborto (FR-048): exige digitar "ABORTAR"; os destinatários pendentes são cancelados. */
export function AbortCampaignDialog({ open, onOpenChange, codigo, onConfirm }: AbortCampaignDialogProps) {
    const [typed, setTyped] = useState("")
    const confirmed = typed.trim() === ABORT_CONFIRMATION
    return (
        <Modal
            open={open}
            onOpenChange={(value) => {
                if (!value) setTyped("")
                onOpenChange(value)
            }}
            size="sm"
            icon={OctagonX}
            isDanger
            title={`Abortar ${codigo}?`}
            description={`Os destinatários pendentes são cancelados e as mensagens já enviadas não voltam atrás. Digite ${ABORT_CONFIRMATION} para confirmar.`}
            footer={
                <>
                    <ModalClose>
                        <Button>Cancelar</Button>
                    </ModalClose>
                    <Button
                        appearance="danger"
                        disabled={!confirmed}
                        onClick={() => {
                            setTyped("")
                            onConfirm()
                        }}
                    >
                        Abortar campanha
                    </Button>
                </>
            }
        >
            <TextField id="abort-confirmation" label="Confirmação" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
        </Modal>
    )
}
