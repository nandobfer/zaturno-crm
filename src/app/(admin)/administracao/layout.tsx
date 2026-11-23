import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { getAuthEntry } from "@/lib/auth/server"
import { isTermsAcceptancePending } from "@/lib/auth/terms"
import { TermsAcceptanceScreen } from "@/features/legal/components/TermsAcceptanceScreen"
import { isCompanySetupPending } from "@/lib/auth/company-setup"
import { CompanySetupScreen } from "@/features/companies/components/onboarding/CompanySetupScreen"
import { GlobalShell } from "@/features/layout/components/GlobalShell"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { listUserCompanies } from "@/features/users/services/me-service"

/**
 * Administração GLOBAL (fora do `/[slug]`): empresas, usuários, perfis, integrações e auditoria. Usa o menu único
 * (#12), com a seção Empresas a partir dos CRMs acessíveis da pessoa.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    // Aceite dos termos vigentes pendente (ZC-9): só aceitar ou sair.
    if (await isTermsAcceptancePending(entry.ctx)) return <TermsAcceptanceScreen />
    // Primeiro login com Google sem empresa (ZC-11): só criar a empresa ou sair.
    if (isCompanySetupPending(entry.ctx)) return <CompanySetupScreen />
    return (
        <GlobalShell area="admin" companies={await listUserCompanies(entry.ctx)}>
            {children}
        </GlobalShell>
    )
}
