"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Gem, Lock, Megaphone, Award, TrendingUp } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Skeleton } from "@/components/zaturno/skeleton"
import { PresetDateRangeFilter, lastDaysPreset } from "@/components/crm/preset-date-range-filter"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { DEFAULT_CAMPAIGN_FILTERS, useCampaigns } from "@/features/campaigns/hooks/useCampaigns"
import { BarsChart } from "@/features/dashboard/components/charts"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { INDICATION_LABELS, INDICATION_REASONS, NO_CLASS, NO_CLASS_LABEL } from "../../constants"
import { useClassificadorStatus } from "../../hooks/useClassificador"
import { DEFAULT_RESULTS_FILTERS, useIndicationResults, useResultsFilters } from "../../hooks/useOpportunities"
import type { IndicationResultsDto, ResponseRate } from "../../types"
import { ResultsCampaignTable } from "./ResultsCampaignTable"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
const PRESETS = [lastDaysPreset(30), lastDaysPreset(90), lastDaysPreset(180)]

/** Taxa em % (uma casa) para os gráficos; sem envio = lacuna. */
export const ratePercent = (rate: ResponseRate) => (rate.taxa === null ? null : Math.round(rate.taxa * 1000) / 10)

/**
 * Agente Classificador › Resultado: taxa de resposta dos indicados × não indicados por campanha aprovada,
 * com o detalhe por motivo e por classe (congelados na aprovação). Filtros na URL; padrão: últimos 90 dias.
 */
export function IndicationResultsView() {
    const { can, isLoading: loadingPermissions } = usePermissions()
    const status = useClassificadorStatus()
    const allowed = can("classificador.results")
    const on = status.data?.ativo === true
    const [filters, setFilters, reset] = useResultsFilters()
    const query = useIndicationResults(filters, allowed && on)
    const campaigns = useCampaigns(DEFAULT_CAMPAIGN_FILTERS, allowed && on)
    const hasFilters = JSON.stringify(filters) !== JSON.stringify(DEFAULT_RESULTS_FILTERS)

    if (!loadingPermissions && !allowed) return <EmptyState icon={Lock} title="Sem acesso ao resultado das indicações" description="Seu cargo não permite ver o resultado das indicações do Agente Classificador." />
    if (status.data && !on) return <EmptyState icon={Award} title="Agente Classificador desligado" description="O resultado aparece quando o administrador liga o Classificador em Configurações." />

    const data = query.data
    const state = query.isLoading || status.isLoading ? "loading" : query.isError ? "error" : !data || data.campanhas.length === 0 ? "empty" : "data"
    const classOptions = [...(status.data?.classes ?? []).map((item) => ({ value: item.id, label: item.nome })), { value: NO_CLASS, label: NO_CLASS_LABEL }]

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.indicationResults} description="As indicações do Classificador funcionam? Compare a taxa de resposta de quem foi indicado com a de quem não foi." />
            <ListFilters total={data?.campanhas.length ?? 0} onClear={reset}>
                <FilterGroup label="Período" className="min-w-[220px] flex-1">
                    <PresetDateRangeFilter
                        startDate={filters.de || data?.periodo.de || ""}
                        endDate={filters.ate || data?.periodo.ate || ""}
                        onChange={(range) => setFilters({ ...filters, de: range.startDate, ate: range.endDate })}
                        presets={PRESETS}
                        emptyLabel="Últimos 90 dias"
                    />
                </FilterGroup>
                <FilterGroup label="Campanha" className="min-w-[200px] flex-1">
                    <CadastroMultiSelect
                        options={(campaigns.data ?? []).filter((item) => item.status !== "rascunho").map((item) => ({ value: item.id, label: `${item.codigo} · ${item.nome}` }))}
                        selected={filters.campanha}
                        onSelect={(campanha) => setFilters({ ...filters, campanha })}
                        placeholder="Todas"
                        icon={Megaphone}
                        searchable
                        searchPlaceholder="Buscar campanha..."
                    />
                </FilterGroup>
                <FilterGroup label="Motivo" className="min-w-[180px] flex-1">
                    <CadastroMultiSelect options={INDICATION_REASONS.map((reason) => ({ value: reason, label: INDICATION_LABELS[reason] }))} selected={filters.motivo} onSelect={(motivo) => setFilters({ ...filters, motivo })} placeholder="Todos" icon={Award} />
                </FilterGroup>
                <FilterGroup label="Classe" className="min-w-[160px] flex-1">
                    <CadastroMultiSelect options={classOptions} selected={filters.classe} onSelect={(classe) => setFilters({ ...filters, classe })} placeholder="Todas" icon={Gem} />
                </FilterGroup>
            </ListFilters>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...stateMotion} className="space-y-6">
                    {state === "loading" && <Skeleton shape="rect" className="h-72" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar. Tente de novo." onRetry={() => void query.refetch()} retryLabel="Tentar de novo" />}
                    {state === "empty" && <EmptyState icon={TrendingUp} title="Nenhuma campanha com indicações do Classificador neste período." actionLabel={hasFilters ? "Limpar filtros" : undefined} onAction={hasFilters ? reset : undefined} />}
                    {state === "data" && data && <ResultsBody data={data} />}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}

function ResultsBody({ data }: { data: IndicationResultsDto }) {
    const footer = (rate: ResponseRate) => `${rate.respostas.toLocaleString("pt-BR")} respostas de ${rate.enviados.toLocaleString("pt-BR")} enviados`
    return (
        <>
            <ResultsCampaignTable campaigns={data.campanhas} />
            <div className="grid gap-6 lg:grid-cols-2">
                <section className="space-y-2 rounded-md border bg-card p-4" aria-label="Taxa de resposta por motivo">
                    <h2 className="text-sm font-semibold">Taxa de resposta por motivo</h2>
                    <BarsChart
                        label="Taxa de resposta por motivo"
                        format="percent"
                        orientation="bars"
                        showValues
                        series={[{ key: "taxa", label: "Taxa de resposta" }]}
                        data={data.porMotivo.map((row) => ({ id: row.motivo, label: INDICATION_LABELS[row.motivo], values: { taxa: ratePercent(row) }, hint: footer(row) }))}
                    />
                </section>
                <section className="space-y-2 rounded-md border bg-card p-4" aria-label="Taxa de resposta por classe">
                    <h2 className="text-sm font-semibold">Taxa de resposta por classe</h2>
                    <BarsChart
                        label="Taxa de resposta por classe"
                        format="percent"
                        orientation="bars"
                        showValues
                        series={[{ key: "taxa", label: "Taxa de resposta" }]}
                        data={data.porClasse.map((row) => ({ id: row.nome, label: row.nome, values: { taxa: ratePercent(row) }, hint: footer(row) }))}
                    />
                </section>
            </div>
        </>
    )
}
