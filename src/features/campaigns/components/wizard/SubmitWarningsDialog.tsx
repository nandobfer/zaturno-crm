"use client"

import { Info } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Modal, ModalClose } from "@/components/zaturno/modal"
import type { SubmitBlocker } from "./ConfirmStep"

interface SubmitWarningsDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    warnings: SubmitBlocker[]
    onConfirm: () => void
}

/** Avisos antes de enviar para aprovação (não impedem: a pessoa confirma ou volta para ajustar). */
export function SubmitWarningsDialog({ open, onOpenChange, warnings, onConfirm }: SubmitWarningsDialogProps) {
    return (
        // Modal (e não a confirmação do DS): a lista de avisos não cabe na descrição.
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            size="sm"
            title="Enviar para aprovação mesmo assim?"
            description="Confira os avisos da campanha antes de enviar."
            footer={
                <>
                    <ModalClose>
                        <Button>Voltar e ajustar</Button>
                    </ModalClose>
                    <Button
                        appearance="primary"
                        onClick={() => {
                            onConfirm()
                            onOpenChange(false)
                        }}
                    >
                        Enviar para aprovação
                    </Button>
                </>
            }
        >
            <ul className="space-y-2">
                {warnings.map((warning) => (
                    <li key={warning.message} className="flex items-start gap-2 rounded-md border border-[color-mix(in_oklab,var(--sp-text-information)_35%,transparent)] bg-information p-2.5 text-sm text-information">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {warning.message}
                    </li>
                ))}
            </ul>
        </Modal>
    )
}
