"use client"

import Link from "next/link"
import { ExternalLink, List, Megaphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CampaignStatusPill } from "@/features/campaigns/components/list/CampaignStatusPill"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CampaignReportFilters } from "../../hooks/useCampaignReport"
import type { CampaignReportDto } from "../../types"

const fullDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

/** Link da tela de clientes levando os filtros de regional, filial e vendedor ativos. */
export function campaignClientsHref(slug: string, campaignId: string, filters: Pick<CampaignReportFilters, "regional" | "filiais" | "vendedores">): string {
    const params = new URLSearchParams()
    if (filters.regional.length) params.set("regional", filters.regional.join(","))
    if (filters.filiais.length) params.set("filiais", filters.filiais.join(","))
    if (filters.vendedores.length) params.set("vendedores", filters.vendedores.join(","))
    const query = params.toString()
    return `/${slug}/campanhas/${campaignId}/clientes${query ? `?${query}` : ""}`
}

/** Cabeçalho do relatório: campanha, situação, vigência do disparo, recorte e os atalhos. */
export function CampaignReportHeader({ report }: { report: CampaignReportDto }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const campanha = report.campanha!
    const vigencia = report.vigencia!
    const periodo = report.periodo
    // Atalho usa os filtros EFETIVOS (o servidor descarta o que está fora do escopo).
    const filters = { regional: report.filtros.regional, filiais: report.filtros.filial, vendedores: report.filtros.vendedor }

    return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card p-3">
            <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted text-primary">
                    <Megaphone className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                        <span className="min-w-0 truncate">
                            <span className="text-muted-foreground">{campanha.codigo}</span> · {campanha.nome}
                        </span>
                        <CampaignStatusPill status={campanha.status} />
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                        Disparo desde {fullDay(vigencia.de)}
                        {campanha.fim ? ` até ${fullDay(vigencia.ate)}` : campanha.status === "pausada" ? " · pausado" : " · em andamento"}
                        {periodo && ` · mostrando ${periodo.de === periodo.ate ? fullDay(periodo.de) : `${fullDay(periodo.de)} a ${fullDay(periodo.ate)}`}`}
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                {can("campaigns.clients") && (
                    <Button asChild size="sm">
                        <Link href={campaignClientsHref(slug, campanha.id, filters)}>
                            <List className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Ver clientes da campanha
                        </Link>
                    </Button>
                )}
                {can("campaigns.view") && (
                    <Button asChild size="sm" variant="outline">
                        <Link href={`/${slug}/campanhas/${campanha.id}`}>
                            <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Abrir campanha
                        </Link>
                    </Button>
                )}
            </div>
        </div>
    )
}
