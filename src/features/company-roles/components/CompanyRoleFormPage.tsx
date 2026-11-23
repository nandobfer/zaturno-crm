"use client"

import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import { companyRolesPath } from "../constants"
import { useCompanyRole } from "../hooks/useCompanyRole"
import { useCompanyRolesRealtime } from "../hooks/useCompanyRolesRealtime"
import { CompanyRoleForm } from "./CompanyRoleForm"

/** Página de criação/edição/leitura de perfil da empresa (ZC-26). */
export function CompanyRoleFormPage({ roleId }: { roleId?: string }) {
    const router = useRouter()
    const slug = useCompanySlug()
    const { data: role, isLoading, error, refetch } = useCompanyRole(roleId)
    useCompanyRolesRealtime()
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
        return <ErrorState title="Perfil não encontrado" description="Ele pode ter sido excluído ou não pertencer a esta empresa." onRetry={() => void refetch()} />
    }

    return <CompanyRoleForm role={roleId ? role : undefined} onCancel={() => router.push(companyRolesPath(slug))} />
}
