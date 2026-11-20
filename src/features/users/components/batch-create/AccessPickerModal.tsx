"use client"

import { useState, type ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"

interface AccessPickerModalProps<T> {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    description: string
    icon: LucideIcon
    value: T
    onApply: (value: T) => void
    /** Corpo do modal, editando um rascunho: só vale ao clicar em Aplicar. */
    children: (draft: T, setDraft: (value: T) => void) => ReactNode
}

/**
 * Modal de escolha dos acessos do cadastro em lote (perfis ou empresas). Edita um rascunho:
 * Cancelar, Esc ou clique fora descartam; Aplicar grava no formulário. A lista rola só dentro do modal.
 */
export function AccessPickerModal<T>({ open, onOpenChange, title, description, icon, value, onApply, children }: AccessPickerModalProps<T>) {
    const [draft, setDraft] = useState(value)
    const [lastOpen, setLastOpen] = useState(open)
    // Cada abertura começa do valor atual do formulário (ajuste de estado no render, sem efeito).
    if (open !== lastOpen) {
        setLastOpen(open)
        if (open) setDraft(value)
    }

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={title}
            description={description}
            icon={icon}
            size="lg"
            className="max-h-[min(90vh,44rem)]"
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button
                        appearance="primary"
                        onClick={() => {
                            onApply(draft)
                            onOpenChange(false)
                        }}
                    >
                        Aplicar
                    </Button>
                </>
            }
        >
            <div className="space-y-3 py-2">{children(draft, setDraft)}</div>
        </Modal>
    )
}
