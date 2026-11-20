"use client"

import { Button } from "@/components/zaturno/button"

interface DetailActionsProps {
    dirty: boolean
    pending: boolean
    onUndo: () => void
}

/** Rodapé do formulário: desfazer e salvar. */
export function DetailActions({ dirty, pending, onUndo }: DetailActionsProps) {
    return (
        <div className="flex justify-end gap-2 border-t border-default pt-6">
            <Button type="button" iconBefore="undo-2" onClick={onUndo} disabled={!dirty || pending}>
                Desfazer
            </Button>
            <Button type="submit" appearance="primary" iconBefore="save" disabled={!dirty} isLoading={pending}>
                Salvar
            </Button>
        </div>
    )
}
