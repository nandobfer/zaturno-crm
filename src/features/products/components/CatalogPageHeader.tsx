"use client"

import type { ReactNode } from "react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"

interface CatalogPageHeaderProps {
    /** Caminho da lista, sem o slug (ex.: `/produtos`). */
    backPath: string
    /** Nome da lista na trilha (ex.: "Produtos"). */
    backLabel: string
    title: string
    description: string
    badge?: ReactNode
    actions?: ReactNode
}

/** Cabeçalho das páginas de produto e de oferta (`PageHeader`, #188): trilha de volta, título, selo e ações. */
export function CatalogPageHeader({ backPath, backLabel, title, description, badge, actions }: CatalogPageHeaderProps) {
    const slug = useCompanySlug()
    useDocumentTitle(title)
    return <PageHeader title={title} titleAdornment={badge} description={description} actions={actions} trail={{ label: backLabel, href: `/${slug}${backPath}` }} />
}
