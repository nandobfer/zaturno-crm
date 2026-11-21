import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { getAuthEntry } from "@/lib/auth/server"
import { isTermsAcceptancePending } from "@/lib/auth/terms"
import { TermsAcceptanceScreen } from "@/features/legal/components/TermsAcceptanceScreen"
import { isCompanySetupPending } from "@/lib/auth/company-setup"
import { CompanySetupScreen } from "@/features/companies/components/onboarding/CompanySetupScreen"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { LearningShell } from "@/features/learning/components/student/LearningShell"

/** Aprender (área dos alunos), GLOBAL e fora do `/[slug]`: abre para todo usuário logado, sem folha de permissão. */
export default async function LearningLayout({ children }: { children: ReactNode }) {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    // Aceite dos termos vigentes pendente (ZC-9): só aceitar ou sair.
    if (await isTermsAcceptancePending(entry.ctx)) return <TermsAcceptanceScreen />
    // Primeiro login com Google sem empresa (ZC-11): só criar a empresa ou sair.
    if (isCompanySetupPending(entry.ctx)) return <CompanySetupScreen />
    return <LearningShell>{children}</LearningShell>
}
