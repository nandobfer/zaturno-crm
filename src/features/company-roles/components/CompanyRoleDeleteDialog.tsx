"use client"

import { useState } from "react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { apiErrorMessage } from "@/lib/api"
import { useCompanyRoles } from "../hooks/useCompanyRoles"
import type { CompanyRoleDto } from "../types"

interface CompanyRoleDeleteDialogProps {
    role: CompanyRoleDto | null
    onOpenChange: (open: boolean) => void
}

/** Confirmação explícita de exclusão do perfil da empresa. Na falha, o diálogo continua aberto com o motivo. */
export function CompanyRoleDeleteDialog({ role, onOpenChange }: CompanyRoleDeleteDialogProps) {
    const { deleteRole } = useCompanyRoles()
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
            description={
                role?.origemRoleId
                    ? `O perfil “${role.nome}” será excluído desta empresa. O perfil global continua existindo, mas não volta a ser criado aqui.`
                    : `O perfil ${role ? `“${role.nome}”` : "selecionado"} será excluído permanentemente desta empresa.`
            }
            confirmLabel="Excluir perfil"
            errorMessage={erro}
            onConfirm={handleDelete}
        />
    )
}
