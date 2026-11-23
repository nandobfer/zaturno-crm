"use client"

import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { CircleDollarSign, Megaphone } from "lucide-react"
import { DEFAULT_FUNNEL_BOARD, kanbanColumns, outcomeColumns } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import type { DashboardFilters } from "../hooks/useDashboardFilters"
import { useResults } from "../hooks/useResults"
import type { ResultsDto } from "../types"
import { DonutChart, FunnelSteps, RankedBarsCard, TrendLineChart } from "./charts"
import { CampaignGoalsSummaryCard } from "./CampaignGoalsSummaryCard"
import { IndicatorCard } from "./IndicatorCard"
import { Section, TabContent } from "./TabContent"

const icon = (Icon: typeof CircleDollarSign) => <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />

/**
 * "Resultados": convertido, cotação aceita de campanha, funil por etapa e convertido por
 * filial; para a Diretoria também por regional e mês a mês contra o ano anterior. O card "Metas das
 * campanhas" resume as metas financeiras das campanhas do período ("Ver campanhas" abre a aba).
 */
export function ResultsTab({ filters, onSeeCampaigns }: { filters: DashboardFilters; onSeeCampaigns?: () => void }) {
    const query = useResults(filters)
    return <TabContent query={query} label="os resultados">{(data) => <ResultsContent data={data} onSeeCampaigns={onSeeCampaigns} />}</TabContent>
}

function ResultsContent({ data, onSeeCampaigns }: { data: ResultsDto; onSeeCampaigns?: () => void }) {
    // Etapas e cores do quadro da empresa (ZC-29), inclusive as colunas criadas pela pessoa.
    const board = useFunnelBoard().board ?? DEFAULT_FUNNEL_BOARD
    const regions = (data.porRegional ?? []).filter((region) => region.convertido !== null)
    const regionsWithoutData = (data.porRegional ?? []).filter((region) => region.convertido === null).map((region) => region.regional)
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <IndicatorCard title="Convertido no período" value={data.convertido} format="brl" icon={icon(CircleDollarSign)} />
                <IndicatorCard title="Cotação aceita de campanha" value={data.cotacaoAceitaCampanha} format="brl" icon={icon(Megaphone)} />
                <CampaignGoalsSummaryCard summary={data.metasCampanhas} onSeeCampaigns={onSeeCampaigns} className="md:col-span-2" />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
                <Section title="Funil por etapa" description="Leads em cada etapa no período." info="Leads criados ou movimentados no período, na etapa em que estão agora.">
                    <FunnelSteps label="Funil por etapa" steps={kanbanColumns(board).map((stage) => ({ id: stage.key, label: stage.nome, value: data.funil[stage.key] ?? 0, color: stage.cor }))} />
                    <div className="mt-2 flex flex-wrap justify-center gap-2 text-[11px]">
                        {outcomeColumns(board).map((stage) => (
                            <span key={stage.key} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: stage.cor }} aria-hidden />
                                {stage.nome} <b className="font-mono">{(data.funil[stage.key] ?? 0).toLocaleString("pt-BR")}</b>
                            </span>
                        ))}
                    </div>
                </Section>
                <RankedBarsCard
                    title="Convertido por filial"
                    description="Cotações aceitas no período"
                    info="Ordenado pelo valor convertido. Filial sem dado fica no fim, como lacuna, nunca como zero."
                    seriesLabel="Convertido"
                    format="brl"
                    empty="Nenhuma filial no seu escopo."
                    items={data.porFilial.map((branch) => ({ id: branch.filialId, label: branch.nome, value: branch.convertido, hint: branch.regional ?? "Sem regional" }))}
                />
            </div>
            {data.porRegional && (
                <div className="grid gap-3 lg:grid-cols-3">
                    <Section title="Convertido por regional" description="Participação de cada regional.">
                        <DonutChart
                            label="Convertido por regional"
                            format="brl"
                            slices={regions.map((region) => ({ id: region.regional, label: region.regional, value: region.convertido ?? 0 }))}
                            note={regionsWithoutData.length ? `Sem dado no período: ${regionsWithoutData.join(", ")}.` : undefined}
                        />
                    </Section>
                    {data.mensal && (
                        <Section title="Convertido mês a mês" description="Últimos 12 meses contra o mesmo mês do ano anterior." className="lg:col-span-2" info="Mês sem dado fica em branco na linha (lacuna), não como zero.">
                            <TrendLineChart
                                label="Convertido mês a mês"
                                points={data.mensal.map((point) => ({ label: format(parseISO(`${point.mes}-01`), "MMM/yy", { locale: ptBR }), atual: point.valor, anterior: point.anoAnterior }))}
                            />
                        </Section>
                    )}
                </div>
            )}
        </div>
    )
}
