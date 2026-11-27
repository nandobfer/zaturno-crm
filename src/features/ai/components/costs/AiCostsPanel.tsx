"use client"

import { useMemo } from "react"
import { Receipt } from "lucide-react"
import { Combobox } from "@/components/zaturno/combobox"
import { Select } from "@/components/zaturno/select"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { urlFilterCodecs, useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { guideTarget } from "@/features/guides/catalog/targets"
import { UsagePanel } from "@/features/integrations/components/usage/UsagePanel"
import { usageView, useUsageRange } from "@/features/integrations/components/usage/useUsageRange"
import { AI_COST_AGENT_IDS, AI_COST_AGENT_LABELS, AI_COSTS_NO_COMPANY, aiCostsCompanySchema, isAiCostAgentId, type AiCostAgentId, type AiCostsQuery } from "../../costs"
import { useAiCosts } from "../../hooks/useAiCosts"
import { AiCostAgentsTable } from "./AiCostAgentsTable"
import { AiCostBreakdown } from "./AiCostBreakdown"
import { AiCostByDayChart } from "./AiCostByDayChart"
import { AiCostKpis } from "./AiCostKpis"
import { CostNotes } from "./CostNotes"

const ALL = "todos"
const FILTER_DEFAULTS = { agente: ALL, empresa: "" }
const FILTER_SCHEMA = { agente: urlFilterCodecs.string(), empresa: urlFilterCodecs.string() }
/** Na URL, "Sem empresa" é `empresa=sem-empresa`; na API, `company=none`. */
const URL_NO_COMPANY = "sem-empresa"
const companyOfUrl = (value: string): string | null => {
    const company = value === URL_NO_COMPANY ? AI_COSTS_NO_COMPANY : value
    return company && aiCostsCompanySchema.safeParse(company).success ? company : null
}
const AGENT_OPTIONS = [{ value: ALL, label: "Todos os agentes" }, ...AI_COST_AGENT_IDS.map((id) => ({ value: id, label: AI_COST_AGENT_LABELS[id] }))]

/**
 * Painel "Custos por agente" (ZC-63, aba da página Inteligência artificial): custo de tabela, custo efetivo e economia
 * em US$ e R$ de todos os agentes e usos de IA, por agente, por dia e divididos por provedor, modelo, chave/plano e
 * empresa. Período e agente na URL; tempo real pelo canal da IA.
 */
export function AiCostsPanel() {
    const { range, setRange, query: rangeQuery, reset } = useUsageRange()
    const [filters, setFilters] = useUrlFilters(FILTER_DEFAULTS, FILTER_SCHEMA)
    const agent: AiCostAgentId | null = isAiCostAgentId(filters.agente) ? filters.agente : null
    const company = companyOfUrl(filters.empresa)
    const query = useMemo<AiCostsQuery | null>(() => (rangeQuery ? { ...rangeQuery, ...(agent ? { agent } : {}), ...(company ? { company } : {}) } : null), [rangeQuery, agent, company])
    const costs = useAiCosts(query)
    const data = costs.data
    const selectAgent = (next: AiCostAgentId | null) => setFilters({ ...filters, agente: next ?? ALL })
    const selectCompany = (next: string | null) => setFilters({ ...filters, empresa: !next ? "" : next === AI_COSTS_NO_COMPANY ? URL_NO_COMPANY : next })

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
            emptyDescription="Selecione outro período, agente ou empresa para consultar os custos."
            filters={
                <div className="flex flex-wrap gap-3" {...guideTarget("ia.custos.filtros")}>
                    <FilterGroup label="Agente">
                        <Select id="ai-costs-agent" label="Agente" isLabelHidden value={agent ?? ALL} onValueChange={(value) => selectAgent(isAiCostAgentId(value) ? value : null)} options={AGENT_OPTIONS} />
                    </FilterGroup>
                    <FilterGroup label="Empresa">
                        <Combobox
                            id="ai-costs-company"
                            label="Empresa"
                            isLabelHidden
                            placeholder="Todas as empresas"
                            isClearable
                            isLoading={!data && costs.isFetching}
                            emptyText="Nenhuma empresa com uso no período."
                            value={company ?? undefined}
                            onValueChange={(value) => selectCompany(value ?? null)}
                            options={data?.companyOptions ?? []}
                        />
                    </FilterGroup>
                </div>
            }
        >
            {data && (
                <div className="space-y-4">
                    <AiCostKpis total={data.total} />
                    <AiCostAgentsTable agents={data.agents} selected={agent} onSelect={selectAgent} />
                    <AiCostByDayChart days={data.days} />
                    <AiCostBreakdown breakdown={data.breakdown} selectedCompany={company} onSelectCompany={selectCompany} />
                    <CostNotes cost={data.total} />
                </div>
            )}
        </UsagePanel>
    )
}
