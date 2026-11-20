"use client"

import { useMemo, type ReactNode } from "react"
import { Home, Settings2 } from "lucide-react"
import { companyIcon } from "@/lib/companies/identity"
import { PAGE_TITLES } from "../page-titles"
import { ADMIN_NAV_ITEMS, adminHomeHref } from "../navigation"
import type { NavSectionDef } from "../types"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AppShell } from "./AppShell"

interface HubShellProps {
    companies: readonly { id: string; slug: string; nome: string; icone?: string }[]
    children: ReactNode
}

/** Quem acessa qualquer tela da administração vê o atalho dela no hub. */
const ADMIN_KEYS = ADMIN_NAV_ITEMS.flatMap((item) => item.requires ?? [])

/**
 * Casca do hub (`/`), #188: Início, Meus CRMs (um item por CRM liberado, com o ícone do cadastro — #189) e
 * Grupo › Administração (só para quem acessa alguma tela dela). Tema da plataforma; cada CRM aplica o próprio dentro do `/{slug}`.
 */
export function HubShell({ companies, children }: HubShellProps) {
    const { canAny } = usePermissions()
    const adminHref = adminHomeHref(canAny) ?? "/administracao"
    const sections = useMemo<NavSectionDef[]>(
        () => [
            { id: "inicio", items: [{ href: "/", label: "Início", title: PAGE_TITLES.home, icon: Home }] },
            {
                id: "crms",
                label: "Meus CRMs",
                items: companies.map((company) => ({ href: `/${company.slug}`, label: company.nome, title: company.nome, icon: companyIcon(company.icone) })),
            },
            { id: "grupo", label: "Grupo", items: [{ href: adminHref, label: "Administração", title: "Administração", icon: Settings2, requires: ADMIN_KEYS }] },
        ],
        [companies, adminHref],
    )

    return (
        <AppShell area="hub" sections={sections} basePath="" navLabel="Menu do início" homeHref="/">
            {children}
        </AppShell>
    )
}
