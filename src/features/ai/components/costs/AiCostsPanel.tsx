"use client"

import { useMemo } from "react"
import { Receipt } from "lucide-react"
import { Select } from "@/components/zaturno/select"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { urlFilterCodecs, useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { guideTarget } from "@/features/guides/catalog/targets"
import { UsagePanel } from "@/features/integrations/components/usage/UsagePanel"
import { usageView, useUsageRange } from "@/features/integrations/components/usage/useUsageRange"
import { AI_COST_AGENT_IDS, AI_COST_AGENT_LABELS, isAiCostAgentId, type AiCostAgentId, type AiCostsQuery } from "../../costs"
import { useAiCosts } from "../../hooks/useAiCosts"
import { AiCostAgentsTable } from "./AiCostAgentsTable"
import { AiCostBreakdown } from "./AiCostBreakdown"
import { AiCostByDayChart } from "./AiCostByDayChart"
import { AiCostKpis } from "./AiCostKpis"
import { CostNotes } from "./CostNotes"

const ALL = "todos"
const AGENT_DEFAULTS = { agente: ALL }
const AGENT_SCHEMA = { agente: urlFilterCodecs.string() }
const AGENT_OPTIONS = [{ value: ALL, label: "Todos os agentes" }, ...AI_COST_AGENT_IDS.map((id) => ({ value: id, label: AI_COST_AGENT_LABELS[id] }))]

/**
 * Painel "Custos por agente" (ZC-63, aba da página Inteligência artificial): custo de tabela, custo efetivo e economia
 * em US$ e R$ de todos os agentes e usos de IA, por agente, por dia e divididos por provedor, modelo, chave/plano e
 * empresa. Período e agente na URL; tempo real pelo canal da IA.
 */
export function AiCostsPanel() {
    const { range, setRange, query: rangeQuery, reset } = useUsageRange()
    const [filters, setFilters] = useUrlFilters(AGENT_DEFAULTS, AGENT_SCHEMA)
    const agent: AiCostAgentId | null = isAiCostAgentId(filters.agente) ? filters.agente : null
    const query = useMemo<AiCostsQuery | null>(() => (rangeQuery ? { ...rangeQuery, ...(agent ? { agent } : {}) } : null), [rangeQuery, agent])
    const costs = useAiCosts(query)
    const data = costs.data
    const selectAgent = (next: AiCostAgentId | null) => setFilters({ agente: next ?? ALL })

    return (
        <UsagePanel
            title="Custos por agente"
            icon={Receipt}
            description="Custo de tabela (quanto as chamadas custariam pagas por uso), custo efetivo (pelo plano de cobrança de cada chave) e economia, em US$ e em R$ pela PTAX do dia. Dias sem uso de uma assinatura ficam como ociosidade e não entram em nenhum agente."
            range={range}
            onRangeChange={setRange}
            onResetRange={reset}
            view={usageView(query, costs, !data?.total.requests)}
            fetching={costs.isFetching}
            onRefresh={() => void costs.refetch()}
            error={costs.error}
            emptyTitle="Nenhum uso de IA neste período"
            emptyDescription="Selecione outro período ou outro agente para consultar os custos."
            filters={
                <div {...guideTarget("ia.custos.filtros")}>
                    <FilterGroup label="Agente">
                        <Select id="ai-costs-agent" label="Agente" isLabelHidden value={agent ?? ALL} onValueChange={(value) => selectAgent(isAiCostAgentId(value) ? value : null)} options={AGENT_OPTIONS} />
                    </FilterGroup>
                </div>
            }
        >
            {data && (
                <div className="space-y-4">
                    <AiCostKpis total={data.total} />
                    <AiCostAgentsTable agents={data.agents} selected={agent} onSelect={selectAgent} />
                    <AiCostByDayChart days={data.days} />
                    <AiCostBreakdown breakdown={data.breakdown} />
                    <CostNotes cost={data.total} />
                </div>
            )}
        </UsagePanel>
    )
}
