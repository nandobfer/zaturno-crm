"use client"

import { Modal } from "@/components/zaturno/modal"
import type { IgnoreAlertData } from "../schemas"
import { IgnoreReasonForm } from "./IgnoreReasonForm"

interface IgnoreAlertDialogProps {
    alert: { id: string; titulo: string } | null
    onOpenChange: (open: boolean) => void
    onConfirm: (id: string, data: IgnoreAlertData) => void
}

/** "Ignorar alerta" (Modal do DS): motivo obrigatório; com "Outro", o detalhe também. */
export function IgnoreAlertDialog({ alert, onOpenChange, onConfirm }: IgnoreAlertDialogProps) {
    const close = () => onOpenChange(false)
    return (
        <Modal open={alert !== null} onOpenChange={onOpenChange} size="sm" icon="eye-off" title="Ignorar alerta" description="O alerta sai da lista e só volta se o problema acontecer de novo.">
            {alert && (
                // Monta a cada alerta: o motivo começa vazio.
                <div key={alert.id} className="flex flex-col gap-200 pb-050">
                    <p className="rounded-200 bg-surface-sunken px-200 py-150 text-body font-semibold text-default">{alert.titulo}</p>
                    <IgnoreReasonForm
                        confirmLabel="Ignorar alerta"
                        onCancel={close}
                        onConfirm={(data) => {
                            onConfirm(alert.id, data)
                            close()
                        }}
                    />
                </div>
            )}
        </Modal>
    )
}
