"use client"

import { useCallback, useState } from "react"
import { CircleDot, Megaphone } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCampaign } from "../../hooks/useCampaign"
import { useCampaignsRealtime } from "../../hooks/useCampaignsRealtime"
import { RECIPIENT_STATE_FILTERS } from "../../schemas"
import type { CampaignDetailDto } from "../../types"
import { CampaignPageHeader } from "../CampaignPageHeader"
import { CampaignRecipientsTable } from "../dispatch/CampaignRecipientsTable"
import { RECIPIENT_STATE_LABEL } from "../dispatch/RecipientStatePill"

type RecipientState = (typeof RECIPIENT_STATE_FILTERS)[number]
interface SendsFilters {
    estados: RecipientState[]
}

export const DEFAULT_SENDS_FILTERS: SendsFilters = { estados: [] }
export const SENDS_FILTER_SCHEMA: UrlFilterSchema<SendsFilters> = { estados: urlFilterCodecs.strings<RecipientState>(RECIPIENT_STATE_FILTERS) }

/** Total do progresso nos estados filtrados (contador do cartão de filtros, sem esperar todas as páginas). */
export function totalForStates(campaign: CampaignDetailDto, estados: RecipientState[]): number | undefined {
    const p = campaign.disparo.progresso
    if (!p) return undefined
    const byState: Record<RecipientState, number> = { pending: p.pendentes, sending: p.enviando, sent: p.enviados, failed: p.falhas, cancelled: p.cancelados, excluded: p.excluidos }
    return estados.length ? estados.reduce((sum, estado) => sum + byState[estado], 0) : p.total
}

/** Página "Envios" da campanha: destinatários do disparo com filtros na URL (padrão das listas). */
export function CampaignSendsView({ id }: { id: string }) {
    const slug = useCompanySlug()
    const { data: campaign, isLoading, isError, error, refetch } = useCampaign(id)
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_SENDS_FILTERS, SENDS_FILTER_SCHEMA)
    const [loaded, setLoaded] = useState<{ count: number; complete: boolean } | null>(null)
    const onLoaded = useCallback((count: number, complete: boolean) => setLoaded({ count, complete }), [])
    useCampaignsRealtime()

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-[480px]" />
            </div>
        )
    if (isError || !campaign) {
        const status = (error as { response?: { status?: number } } | null)?.response?.status
        if (status === 404 || !isError) return <EmptyState icon={Megaphone} title="Campanha não encontrada" description="Ela não existe ou está fora do seu escopo." />
        return <ErrorState title="Não foi possível carregar a campanha" onRetry={() => void refetch()} />
    }
    const total = totalForStates(campaign, filters.estados) ?? (loaded?.complete ? loaded.count : undefined)

    return (
        <div className="flex flex-col gap-6">
            <CampaignPageHeader
                title={`Envios · ${campaign.codigo}`}
                description={`${campaign.nome}: estado de cada destinatário, entrega e resposta.`}
                status={campaign.status}
                trail={{ label: `Campanha ${campaign.codigo}`, href: `/${slug}/campanhas/${campaign.id}` }}
            />
            <ListFilters total={total} onClear={resetFilters}>
                <FilterGroup label="Estado" className="min-w-[200px] flex-1">
                    <CadastroMultiSelect
                        options={RECIPIENT_STATE_FILTERS.map((estado) => ({ value: estado, label: RECIPIENT_STATE_LABEL[estado]! }))}
                        selected={filters.estados}
                        onSelect={(estados) => setFilters({ ...filters, estados: estados as RecipientState[] })}
                        placeholder="Todos"
                        icon={CircleDot}
                    />
                </FilterGroup>
            </ListFilters>
            <CadastroTableCard>
                {campaign.disparo.publicada ? (
                    <CampaignRecipientsTable campaignId={campaign.id} estados={filters.estados} hasFilters={filters.estados.length > 0} onClearFilters={resetFilters} onLoaded={onLoaded} />
                ) : (
                    <EmptyState icon={Megaphone} title="Campanha ainda não aprovada" description="Os envios aparecem aqui depois que a campanha é aprovada." />
                )}
            </CadastroTableCard>
        </div>
    )
}
