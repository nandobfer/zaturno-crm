"use client"

import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"

interface DeleteBlockedDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    description: string
    /** Ação alternativa ("Arquivar curso"). Sem ela (item já arquivado), só "Entendi". */
    archiveLabel?: string
    onArchive?: () => void | Promise<void>
}

/** Bloqueio de exclusão por haver pessoas com progresso: sugere arquivar. */
export function DeleteBlockedDialog({ open, onOpenChange, title, description, archiveLabel, onArchive }: DeleteBlockedDialogProps) {
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={title}
            description={description}
            size="sm"
            footer={
                archiveLabel && onArchive ? (
                    <>
                        <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                        <Button
                            appearance="primary"
                            onClick={async () => {
                                await onArchive()
                                onOpenChange(false)
                            }}
                        >
                            {archiveLabel}
                        </Button>
                    </>
                ) : (
                    <Button appearance="primary" onClick={() => onOpenChange(false)}>
                        Entendi
                    </Button>
                )
            }
        />
    )
}
