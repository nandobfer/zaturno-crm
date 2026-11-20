"use client"

import { CircleDollarSign, Clock, FileWarning, MessageCircleReply } from "lucide-react"
import type { DashboardFilters } from "../hooks/useDashboardFilters"
import { useMyResults } from "../hooks/useMyResults"
import type { MyResultsDto } from "../types"
import { chartColor, FunnelSteps, GaugeChart, stageColor } from "./charts"
import { IndicatorCard } from "./IndicatorCard"
import { MyCampaignGoals } from "./MyCampaignGoals"
import { Section, TabContent } from "./TabContent"

/**
 * "Meus resultados" (FR-065): só os números do próprio vendedor, sem comparação com colegas,
 * mais as metas das campanhas em andamento da carteira (com a minha contribuição).
 */
export function MyResultsTab({ filters }: { filters: DashboardFilters }) {
    const query = useMyResults(filters)
    return <TabContent query={query} label="os seus resultados">{(data) => <MyResultsContent data={data} />}</TabContent>
}

function MyResultsContent({ data }: { data: MyResultsDto }) {
    const steps = [
        { id: "venda_quente", label: "Potencial em Venda quente", value: data.potencialVendaQuente, color: stageColor("venda_quente") },
        { id: "cotacao", label: "Carteira em cotação", value: data.carteiraEmCotacao, color: chartColor(1) },
        { id: "convertido", label: "Convertido no período", value: data.convertido.valor ?? 0, color: stageColor("convertido") },
    ].sort((a, b) => b.value - a.value)
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <IndicatorCard title="Convertido no período" value={data.convertido} format="brl" icon={<CircleDollarSign />} />
                <IndicatorCard title="Respostas recebidas" value={data.respostas} icon={<MessageCircleReply />} />
                <IndicatorCard title="Tempo médio de resposta" value={data.tempoMedioRespostaMin} format="minutes" icon={<Clock />} />
                <IndicatorCard title="Leads sem proposta" value={data.leadsSemProposta} critical={data.leadsSemProposta > 0} hint="Leads em andamento sem cotação." icon={<FileWarning />} />
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
                <Section title="Taxa de conversão" description="Sobre o valor das cotações do período." info="Valor convertido dividido pelo valor das cotações do período. A marca de antes é o período anterior de mesmo tamanho.">
                    <GaugeChart label="Taxa de conversão" value={data.taxaConversao.valor} previous={data.taxaConversao.anterior} description="Sobre o valor das cotações" />
                </Section>
                <Section title="Do potencial ao convertido" description="Valor em cada estágio da sua carteira." className="lg:col-span-2">
                    <FunnelSteps label="Valor por estágio da carteira" format="brl" steps={steps} />
                </Section>
            </div>
            <MyCampaignGoals />
        </div>
    )
}
