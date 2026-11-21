import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { getAuthEntry } from "@/lib/auth/server"
import { GlobalShell } from "@/features/layout/components/GlobalShell"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { listUserCompanies } from "@/features/users/services/me-service"

/**
 * Administração GLOBAL (fora do `/[slug]`): empresas, usuários, perfis, integrações e auditoria. Usa o menu único
 * (#12), com Meus CRMs a partir dos CRMs acessíveis da pessoa.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    return (
        <GlobalShell area="admin" companies={await listUserCompanies(entry.ctx)}>
            {children}
        </GlobalShell>
    )
}
