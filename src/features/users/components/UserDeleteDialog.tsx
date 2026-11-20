"use client"

import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"

interface UserDeleteDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    user?: { nome: string }
    onConfirm: () => Promise<void>
    /** Ignorado: o ConfirmDialog mostra o carregamento enquanto a Promise de `onConfirm` não termina. */
    isDeleting?: boolean
}

/** Confirmação de exclusão definitiva de usuário (copiada do Smart Desk). */
export function UserDeleteDialog({ open, onOpenChange, user, onConfirm }: UserDeleteDialogProps) {
    if (!user) return null

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Excluir Usuário"
            // O Description do Radix é um <p>: só elementos de linha dentro (<p> dentro de <p> quebra a hidratação).
            description={
                <>
                    Tem certeza que deseja excluir o usuário <span className="font-semibold text-default">{user.nome}</span>? A conta de acesso
                    será removida.
                    <span className="mt-100 block text-danger">Esta ação não pode ser desfeita.</span>
                </>
            }
            confirmLabel="Excluir"
            onConfirm={onConfirm}
        />
    )
}
