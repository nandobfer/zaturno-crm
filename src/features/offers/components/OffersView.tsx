"use client"

import { useRouter } from "next/navigation"
import { Tag } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { CatalogCardGrid } from "@/features/products/components/list/CatalogCardGrid"
import { useCatalogRealtime } from "@/features/products/hooks/useCatalogRealtime"
import { OFFERS_PATH } from "@/features/products/constants"
import { useOffers, useSetOfferActive } from "../hooks/useOffers"
import { DEFAULT_OFFER_FILTERS, OFFER_FILTER_SCHEMA, OfferFilters } from "./OfferFilters"
import { OfferCard } from "./OfferCard"
import { OfferImportControls } from "./OfferImportControls"
import { PAGE_TITLES } from "@/features/layout/page-titles"

/** Tela de ofertas: cadastro, carga por planilha, filtros na URL e interruptor ativa/inativa. */
export function OffersView() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_OFFER_FILTERS, OFFER_FILTER_SCHEMA)
    const { data, isLoading, isError, refetch } = useOffers(filters)
    const setActive = useSetOfferActive()
    useCatalogRealtime()
    const hasFilters = Boolean(filters.busca || filters.situacao.length || filters.produto || filters.de || filters.ate)
    const create = () => router.push(`/${slug}${OFFERS_PATH}/nova`)

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.offers} description="Promoções com vigência, filiais e o desconto de cada produto. A oferta é o que a campanha divulga e a única fonte de itens das cotações.">
                {can("offers.import") && <OfferImportControls />}
                {can("offers.edit") && (
                    <Button appearance="primary" iconBefore="plus" onClick={create}>
                        Nova oferta
                    </Button>
                )}
            </CadastroHeader>

            <OfferFilters values={filters} onChange={setFilters} onClear={resetFilters} total={data?.total ?? 0} />

            {isLoading ? (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-busy="true">
                    {Array.from({ length: 4 }, (_, index) => (
                        <Skeleton key={index} shape="rect" className="h-52" />
                    ))}
                </div>
            ) : isError ? (
                <ErrorState onRetry={() => void refetch()} />
            ) : !data || data.items.length === 0 ? (
                <div className="rounded-md border bg-card">
                    <EmptyState
                        icon={Tag}
                        title={hasFilters ? "Nenhuma oferta com esses filtros" : "Nenhuma oferta cadastrada"}
                        description={hasFilters ? "Ajuste ou limpe os filtros para ver as ofertas." : "Crie uma oferta com os produtos e descontos. Sem oferta vigente, não há campanha nem cotação."}
                        actionLabel={hasFilters ? "Limpar filtros" : can("offers.edit") ? "Nova oferta" : undefined}
                        onAction={hasFilters ? resetFilters : create}
                    />
                </div>
            ) : (
                <CatalogCardGrid
                    items={data.items}
                    getKey={(offer) => offer.id}
                    estimateHeight={230}
                    minColumnWidth={420}
                    maxColumns={2}
                    aria-label="Ofertas"
                    renderItem={(offer) => (
                        <OfferCard
                            offer={offer}
                            canEdit={can("offers.edit")}
                            canStartCampaign={can("campaigns.edit")}
                            onToggleActive={(item, ativa) => setActive.mutate({ id: item.id, ativa })}
                            onStartCampaign={(item) => router.push(`/${slug}/campanhas/nova?oferta=${encodeURIComponent(item.id)}`)}
                        />
                    )}
                />
            )}
        </div>
    )
}
