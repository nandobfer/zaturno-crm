"use client"

import type { HandoffReason } from "@/features/sales-agent/constants"
import type { SalesAgentDashboardDto } from "../../types"
import type { AgentFilters } from "../../hooks/useSalesAgentDashboard"
import { BarsChart, DonutChart } from "../charts"
import { Section, SectionEmpty } from "../TabContent"
import { DESTINATION_LABELS } from "./AgentFiltersBar"

interface Props {
    data: SalesAgentDashboardDto
    filters: AgentFilters
    onToggle: <K extends keyof AgentFilters>(key: K, value: Exclude<AgentFilters[K], "">) => void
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
        </div>
    )
}
