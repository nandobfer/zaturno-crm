import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getAuthEntry } from "@/lib/auth/server"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { NoCompanyAccess } from "@/features/auth/components/NoCompanyAccess"
import { resolveHomeDestination } from "@/features/auth/utils/home-destination"
import { listUserCompanies } from "@/features/users/services/me-service"
import { CompanyHub } from "@/features/companies/components/hub/CompanyHub"
import { HubShell } from "@/features/layout/components/HubShell"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { senderRoleName } from "@/features/conversations/utils/sender-profile"

export const metadata: Metadata = { title: PAGE_TITLES.home }

/**
 * Início. Com dois ou mais CRMs, o hub (#190); com um, vai direto à primeira tela permitida dele (o Dashboard, se liberado). Sem nenhum, a tela de
 * bloqueio (cabeçalho padrão, aviso e Sair). Regra de destino em `resolveHomeDestination`.
 * Sessão sem perfil ativo vê "Acesso não liberado" aqui mesmo (ir ao login geraria loop).
 */
export default async function Home() {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    const auth = entry.ctx

    const companies = await listUserCompanies(auth)
    const destination = resolveHomeDestination(entry.status, companies, (keys) => auth.canAny(keys))
    if (destination.kind === "company") redirect(destination.href)

    if (destination.kind === "hub") {
        return (
            <HubShell companies={companies}>
                <CompanyHub companies={companies} cargo={senderRoleName(auth.roles)} />
            </HubShell>
        )
    }

    return <NoCompanyAccess />
}
