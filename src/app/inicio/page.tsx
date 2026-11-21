import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getAuthEntry } from "@/lib/auth/server"
import { isTermsAcceptancePending } from "@/lib/auth/terms"
import { TermsAcceptanceScreen } from "@/features/legal/components/TermsAcceptanceScreen"
import { isCompanySetupPending } from "@/lib/auth/company-setup"
import { CompanySetupScreen } from "@/features/companies/components/onboarding/CompanySetupScreen"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { NoCompanyAccess } from "@/features/auth/components/NoCompanyAccess"
import { resolveHomeDestination } from "@/features/auth/utils/home-destination"
import { listUserCompanies } from "@/features/users/services/me-service"
import { CompanyHub } from "@/features/companies/components/hub/CompanyHub"
import { GlobalShell } from "@/features/layout/components/GlobalShell"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { senderRoleName } from "@/features/conversations/utils/sender-profile"

export const metadata: Metadata = { title: PAGE_TITLES.home }

/**
 * Início do app (`/inicio`; a raiz `/` é a página pública de apresentação, ZC-9). O administrador cai sempre no hub (#12), com qualquer número de CRMs (sem nenhum, o vazio com "Criar a
 * primeira empresa"). Os demais: com dois ou mais CRMs, o hub (#190); com um, vai direto à primeira tela permitida
 * dele (o Dashboard, se liberado); sem nenhum, a tela de bloqueio (cabeçalho padrão, aviso e Sair). Regra de
 * destino em `resolveHomeDestination`.
 * Sessão sem perfil ativo vê "Acesso não liberado" aqui mesmo (ir ao login geraria loop).
 */
export default async function Home() {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    // Aceite dos termos vigentes pendente (ZC-9): só aceitar ou sair.
    if (await isTermsAcceptancePending(entry.ctx)) return <TermsAcceptanceScreen />
    // Primeiro login com Google sem empresa (ZC-11): só criar a empresa ou sair.
    if (isCompanySetupPending(entry.ctx)) return <CompanySetupScreen />
    const auth = entry.ctx

    const companies = await listUserCompanies(auth)
    const destination = resolveHomeDestination(entry.status, companies, (keys) => auth.canAny(keys))
    if (destination.kind === "company") redirect(destination.href)

    if (destination.kind === "hub") {
        return (
            <GlobalShell area="hub" companies={companies}>
                <CompanyHub companies={companies} cargo={senderRoleName(auth.roles)} />
            </GlobalShell>
        )
    }

    return <NoCompanyAccess />
}
