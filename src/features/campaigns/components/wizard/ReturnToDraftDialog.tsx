"use client"

import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"

interface ReturnToDraftDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: () => void
}

/** Confirmação explícita: editar campanha AGENDADA a devolve para Rascunho (público e aprovação deixam de valer). */
export function ReturnToDraftDialog({ open, onOpenChange, onConfirm }: ReturnToDraftDialogProps) {
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            appearance="primary"
            title="Salvar e devolver para rascunho?"
            description="A campanha está agendada. Ao salvar, ela volta para Rascunho, o público congelado na aprovação é descartado e será preciso submeter e aprovar de novo."
            confirmLabel="Salvar e devolver"
            onConfirm={onConfirm}
        />
    )
}
