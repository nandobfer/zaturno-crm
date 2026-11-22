"use client"

import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import type { CompanyUserDto } from "../types"

interface CompanyUserUnlinkDialogProps {
    user: CompanyUserDto | null
    companyName: string
    onOpenChange: (open: boolean) => void
    onConfirm: () => Promise<void> | void
}

/** Confirmação de remover o vínculo: diz o que acontece (e o que NÃO acontece) com a conta da pessoa. */
export function CompanyUserUnlinkDialog({ user, companyName, onOpenChange, onConfirm }: CompanyUserUnlinkDialogProps) {
    if (!user) return null
    return (
        <ConfirmDialog
            open
            onOpenChange={onOpenChange}
            title={`Remover ${user.nome} de ${companyName}?`}
            // O Description do Radix é um <p>: só elementos de linha dentro.
            description={
                <>
                    Remove o acesso de <span className="font-semibold text-default">{user.nome}</span> a esta empresa. A conta e o acesso às
                    outras empresas dela continuam.
                    {user.acessoTodasEmpresas && (
                        <span className="mt-100 block text-warning">
                            Atenção: o perfil global desta pessoa dá acesso a todas as empresas. Ela continuará acessando esta empresa até um
                            administrador trocar o perfil.
                        </span>
                    )}
                </>
            }
            confirmLabel="Remover vínculo"
            onConfirm={onConfirm}
        />
    )
}
