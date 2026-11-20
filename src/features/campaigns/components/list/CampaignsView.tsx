"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Megaphone } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer } from "@/components/motion/presets"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { DEFAULT_CAMPAIGN_FILTERS, useCampaigns } from "../../hooks/useCampaigns"
import { useCampaignsRealtime } from "../../hooks/useCampaignsRealtime"
import { CampaignCard, CampaignCardSkeleton } from "./CampaignCard"
import { CAMPAIGN_FILTER_SCHEMA, CampaignFilters } from "./CampaignFilters"
import { PAGE_TITLES } from "@/features/layout/page-titles"

/** Lista de campanhas (FR-047, FR-060): filtros na URL, estados de carga/vazio/erro, tempo real. */
export function CampaignsView() {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_CAMPAIGN_FILTERS, CAMPAIGN_FILTER_SCHEMA)
    const { data, isLoading, isError, refetch } = useCampaigns(filters)
    useCampaignsRealtime()
    const hasFilters = Boolean(filters.busca || filters.status.length || filters.de || filters.ate)
    const canCreate = can("campaigns.edit")

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader
                title={PAGE_TITLES.campaigns}
                description="Crie a campanha em 5 etapas, envie para aprovação e acompanhe o agendamento."
            >
                {canCreate && (
                    <Button asChild appearance="primary" iconBefore="plus">
                        <Link href={`/${slug}/campanhas/nova`}>Nova campanha</Link>
                    </Button>
                )}
            </CadastroHeader>

            <CampaignFilters values={filters} onChange={setFilters} onClear={resetFilters} total={data?.length ?? 0} />

            {isLoading ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
                    {Array.from({ length: 6 }, (_, i) => (
                        <CampaignCardSkeleton key={i} />
                    ))}
                </div>
            ) : isError ? (
                <ErrorState title="Não foi possível carregar as campanhas" onRetry={() => void refetch()} />
            ) : !data || data.length === 0 ? (
                <div className="rounded-md border bg-card">
                    <EmptyState
                        icon={Megaphone}
                        title={hasFilters ? "Nenhuma campanha com esses filtros" : "Nenhuma campanha criada"}
                        description={hasFilters ? "Ajuste ou limpe os filtros para ver as campanhas." : "Crie a primeira campanha a partir de uma oferta ativa."}
                        actionLabel={hasFilters ? "Limpar filtros" : undefined}
                        onAction={resetFilters}
                    >
                        {!hasFilters && canCreate && (
                            <Button asChild appearance="primary" size="sm">
                                <Link href={`/${slug}/campanhas/nova`}>Criar campanha</Link>
                            </Button>
                        )}
                    </EmptyState>
                </div>
            ) : (
                <motion.div variants={listContainer} initial="hidden" animate="visible" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <AnimatePresence initial={false}>
                        {data.map((campaign) => (
                            <CampaignCard key={campaign.id} campaign={campaign} />
                        ))}
                    </AnimatePresence>
                </motion.div>
            )}
        </div>
    )
}
