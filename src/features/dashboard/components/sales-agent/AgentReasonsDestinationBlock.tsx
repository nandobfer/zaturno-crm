"use client"

import type { HandoffReason } from "@/features/sales-agent/constants"
import type { SalesAgentDashboardDto } from "../../types"
import type { AgentFilters } from "../../hooks/useSalesAgentDashboard"
import { BarsChart, DonutChart } from "../charts"
import { Section, SectionEmpty } from "../TabContent"
import { DESTINATION_LABELS } from "./AgentFiltersBar"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"

interface Props {
    data: SalesAgentDashboardDto
    filters: AgentFilters
    onToggle: <K extends keyof AgentFilters>(key: K, value: Exclude<AgentFilters[K], "">) => void
}

/** ZC-69: mensagens de robô ignoradas no período, com os motivos (sem atendimento, os filtros do agente não se aplicam). */
function RobotIgnoredSection({ robo }: { robo: SalesAgentDashboardDto["robo"] }) {
    return (
        <Section
            title="Mensagens de robô ignoradas"
            description="O agente não respondeu por reconhecer remetente automático"
            info="Respeitam o período e a filial. Motivo, destino, cotação, segmento e grupo não se aplicam (não há atendimento); com filtro de campanha, o total é zero."
            className="lg:col-span-2"
        >
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
                <AnimatedNumber value={robo.total} className="text-2xl font-semibold tabular-nums" />
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-subtle" aria-label="Motivos das mensagens de robô">
                    {robo.motivos.map((item) => (
                        <li key={item.motivo}>
                            {item.label}: <strong className="tabular-nums text-default">{item.total.toLocaleString("pt-BR")}</strong>
                        </li>
                    ))}
                </ul>
            </div>
        </Section>
    )
}

/** Motivos de passagem (barras, do maior para o menor) e destino (rosca); clicar aplica o filtro. */
export function AgentReasonsDestinationBlock({ data, filters, onToggle }: Props) {
    return (
        <div className="grid gap-3 lg:grid-cols-2">
            <Section title="Motivos de passagem" description="Quantidade e % de cada motivo · clique para filtrar">
                {data.motivos.length === 0 ? (
                    <SectionEmpty>Sem dados no período</SectionEmpty>
                ) : (
                    <BarsChart
                        label="Motivos de passagem"
                        orientation="bars"
                        showValues
                        series={[{ key: "total", label: "Passagens" }]}
                        data={data.motivos.map((item) => ({ id: item.motivo, label: item.label, values: { total: item.total } }))}
                        footer={(datum) => `${data.motivos.find((item) => item.motivo === datum.id)?.pct.toLocaleString("pt-BR") ?? 0}% das passagens`}
                        selected={filters.motivo || null}
                        onSelect={(datum) => onToggle("motivo", datum.id as HandoffReason)}
                    />
                )}
            </Section>
            <Section title="Destino" description="Vendedor × Bolsão · clique para filtrar">
                {data.destinos.length === 0 ? (
                    <SectionEmpty>Sem dados no período</SectionEmpty>
                ) : (
                    <DonutChart
                        label="Destino das passagens"
                        centerLabel="passagens"
                        slices={data.destinos.map((item) => ({ id: item.destino, label: DESTINATION_LABELS[item.destino], value: item.total }))}
                        selected={filters.destino || null}
                        onSelect={(slice) => onToggle("destino", slice.id as keyof typeof DESTINATION_LABELS)}
                    />
                )}
            </Section>
            <RobotIgnoredSection robo={data.robo} />
        </div>
    )
}
