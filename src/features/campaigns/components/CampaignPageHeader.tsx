"use client"

import type { ReactNode } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PageHeader, type PageTrail } from "@/features/layout/components/PageHeader"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import type { CampaignStatus } from "../constants"
import { CampaignStatusPill } from "./list/CampaignStatusPill"
import { PendingChangeBadge } from "./list/PendingChangeBadge"

interface CampaignPageHeaderProps {
    title: string
    description: string
    status?: CampaignStatus
    /** Ações à direita (ex.: disparo). */
    actions?: ReactNode
    /** Selo "Alteração aguardando aprovação" ao lado do status (#293). */
    pendingChange?: boolean
    /** Trilha de volta (padrão: a lista de campanhas). */
    trail?: PageTrail
}

/** Cabeçalho das telas de campanha (`PageHeader`, #188): trilha de volta, título, status e ações. */
export function CampaignPageHeader({ title, description, status, actions, trail, pendingChange = false }: CampaignPageHeaderProps) {
    const slug = useCompanySlug()
    useDocumentTitle(title)
    return (
        <PageHeader
            title={title}
            titleAdornment={
                status && (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                        <CampaignStatusPill status={status} />
                        <PendingChangeBadge show={pendingChange} />
                    </span>
                )
            }
            description={description}
            actions={actions}
            trail={trail ?? { label: "Campanhas", href: `/${slug}/campanhas` }}
        />
    )
}
