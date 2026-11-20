"use client"

import { useState } from "react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { apiErrorMessage } from "@/lib/api"
import { useRoles } from "../hooks/useRoles"
import type { IRole } from "../types"

interface RoleDeleteDialogProps {
    role: IRole | null
    onOpenChange: (open: boolean) => void
}

/**
 * Confirmação explícita de exclusão (copiado do Smart Desk). Na falha, o diálogo continua aberto
 * (o `ConfirmDialog` do DS só fecha quando a ação termina) e mostra o motivo, além do toast.
 */
export function RoleDeleteDialog({ role, onOpenChange }: RoleDeleteDialogProps) {
    const { deleteRole } = useRoles()
    const [erro, setErro] = useState<string>()

    const handleDelete = async () => {
        if (!role) return
        try {
            await deleteRole.mutateAsync(role._id)
            toast.success(`Perfil "${role.nome}" excluído com sucesso`)
        } catch (error: unknown) {
            const message = apiErrorMessage(error, "Não foi possível excluir o perfil")
            setErro(message)
            toast.error(message)
            throw error
        }
    }

    return (
        <ConfirmDialog
            open={Boolean(role)}
            onOpenChange={onOpenChange}
            title="Excluir perfil?"
            description={`O perfil ${role ? `“${role.nome}”` : "selecionado"} será excluído permanentemente.`}
            confirmLabel="Excluir perfil"
            errorMessage={erro}
            onConfirm={handleDelete}
        />
    )
}
