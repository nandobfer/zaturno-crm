"use client"

import { Button } from "@/components/ui/button"
import type { AgentFilters } from "../../hooks/useSalesAgentDashboard"
import type { SalesAgentDashboardDto } from "../../types"
import { BarsChart } from "../charts"
import { Section } from "../TabContent"
import { GROUP_LABELS } from "./AgentFiltersBar"

const METRICS = [
    { id: "taxaCotacao", label: "% com cotação" },
    { id: "taxaConversao", label: "Conversão" },
    { id: "taxaJogadasAceitas", label: "Jogadas aceitas" },
] as const

interface Props {
    groups: NonNullable<SalesAgentDashboardDto["grupos"]>
    filters: AgentFilters
    onToggle: <K extends keyof AgentFilters>(key: K, value: Exclude<AgentFilters[K], "">) => void
}

/** Com jogadas × Controle, lado a lado (só aparece com atendimentos do grupo de controle). */
export function AgentGroupsBlock({ groups, filters, onToggle }: Props) {
    return (
        <Section
            title="Com jogadas × Controle"
            description={`${groups.jogadas.atendimentos.toLocaleString("pt-BR")} com jogadas · ${groups.controle.atendimentos.toLocaleString("pt-BR")} no controle`}
            info="O grupo de controle é atendido sem jogadas. Jogadas aceitas = % dos atendimentos com pelo menos uma jogada aceita."
            action={
                <div className="flex gap-1" role="group" aria-label="Filtrar por grupo">
                    {(Object.keys(GROUP_LABELS) as Array<keyof typeof GROUP_LABELS>).map((group) => (
                        <Button key={group} type="button" size="sm" variant={filters.grupo === group ? "default" : "outline"} aria-pressed={filters.grupo === group} className="h-7 text-xs" onClick={() => onToggle("grupo", group)}>
                            {GROUP_LABELS[group]}
                        </Button>
                    ))}
                </div>
            }
        >
            <BarsChart
                label="Com jogadas × Controle"
                format="percent"
                showValues={false}
                series={[
                    { key: "jogadas", label: GROUP_LABELS.jogadas },
                    { key: "controle", label: GROUP_LABELS.controle },
                ]}
                data={METRICS.map((metric) => ({ id: metric.id, label: metric.label, values: { jogadas: groups.jogadas[metric.id], controle: groups.controle[metric.id] } }))}
            />
        </Section>
    )
}
