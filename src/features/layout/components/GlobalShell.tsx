"use client"

import { useMemo, type ReactNode } from "react"
import { buildGlobalNav, type GlobalNavCompany } from "../navigation"
import { AppShell } from "./AppShell"
import { PlanLimitDialog } from "@/features/company-plan/components/PlanLimitDialog"
import { APP_HOME_PATH } from "@/lib/auth/paths"

/** "Zaturno › Administração › {página}" no topo das telas da administração (#188). */
const ADMIN_TRAIL_ROOT = { label: "Administração", href: "/administracao" }

const NAV_LABEL = { hub: "Menu do início", admin: "Menu da administração" } as const

interface GlobalShellProps {
    /** `hub`: início e "Meu perfil" (sem permissão de rota); `admin`: administração global (RouteGuard por tela). */
    area: "hub" | "admin"
    /** CRMs acessíveis da pessoa (`listUserCompanies`), para a seção Empresas (com o logo de cada uma). */
    companies: readonly GlobalNavCompany[]
    children: ReactNode
}

/**
 * Casca única fora de um CRM (#12): o mesmo menu (Início, Empresas e Administração) no hub, na administração e
 * no "Meu perfil", com as preferências do menu compartilhadas entre as áreas. Tema da plataforma; cada CRM
 * aplica o próprio dentro do `/{slug}`.
 */
export function GlobalShell({ area, companies, children }: GlobalShellProps) {
    const sections = useMemo(() => buildGlobalNav(companies), [companies])
    return (
        <AppShell
            area={area}
            menuScope="hub"
            sections={sections}
            basePath=""
            navLabel={NAV_LABEL[area]}
            homeHref={APP_HOME_PATH}
            trailRoot={area === "admin" ? ADMIN_TRAIL_ROOT : undefined}
        >
            {children}
            {/* Limite do plano de uma empresa atingido numa ação da administração (ZC-12): o aviso, sem "Melhorar plano". */}
            <PlanLimitDialog />
        </AppShell>
    )
}
