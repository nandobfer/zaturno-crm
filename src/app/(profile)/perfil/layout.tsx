import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { getAuthEntry } from "@/lib/auth/server"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { GlobalShell } from "@/features/layout/components/GlobalShell"
import { listUserCompanies } from "@/features/users/services/me-service"

/**
 * "Meu perfil" (#298), GLOBAL e fora do `/[slug]`: abre para todo usuário logado, sem folha de permissão, na
 * moldura do início. É a única página livre da troca obrigatória de senha (é nela que a troca acontece).
 */
export default async function ProfileLayout({ children }: { children: ReactNode }) {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    return (
        <GlobalShell area="hub" companies={await listUserCompanies(entry.ctx)}>
            {children}
        </GlobalShell>
    )
}
