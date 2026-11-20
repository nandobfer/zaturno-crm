"use client"

import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { RoleForm } from "./RoleForm"
import { useRole } from "../hooks/useRoles"

import { ROLES_PATH } from "../constants"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"

/** Página de criação/edição de perfil (copiado do Smart Desk). */
export function RoleFormPage({ roleId }: { roleId?: string }) {
    const router = useRouter()
    const { data: role, isLoading, error } = useRole(roleId)
    // Nome salvo, não o digitado: a aba não muda enquanto o perfil é editado.
    useDocumentTitle(roleId ? role?.nome : null)

    if (roleId && isLoading) {
        return (
            <div className="flex min-h-[50vh] items-center justify-center" role="status">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                <span className="sr-only">Carregando perfil...</span>
            </div>
        )
    }

    if (roleId && (error || !role)) {
        return <p className="rounded-lg border border-destructive p-6 text-destructive">Perfil não encontrado.</p>
    }

    return <RoleForm role={roleId ? role : undefined} onCancel={() => router.push(ROLES_PATH)} />
}
