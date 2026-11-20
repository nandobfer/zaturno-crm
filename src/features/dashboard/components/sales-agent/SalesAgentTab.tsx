"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Bot } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { clearUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { DEFAULT_DASHBOARD_FILTERS, type DashboardFilters } from "../../hooks/useDashboardFilters"
import { DEFAULT_AGENT_FILTERS, hasAgentFilters, useAgentFilters, useSalesAgentDashboard, useSalesAgentRealtime, type AgentFilters } from "../../hooks/useSalesAgentDashboard"
import type { SalesAgentDashboardDto } from "../../types"
import { TabContent } from "../TabContent"
import { AgentBranchTable } from "./AgentBranchTable"
import { AgentEvolutionBlock } from "./AgentEvolutionBlock"
import { AgentFiltersBar } from "./AgentFiltersBar"
import { AgentFunnelBlock } from "./AgentFunnelBlock"
import { AgentGroupsBlock } from "./AgentGroupsBlock"
import { AgentKpis } from "./AgentKpis"
import { AgentReasonsDestinationBlock } from "./AgentReasonsDestinationBlock"
import { AgentSegmentPlaysBlock } from "./AgentSegmentPlaysBlock"
import { AgentSessionsList } from "./AgentSessionsList"

const sameDashboardFilters = (a: DashboardFilters, b: DashboardFilters) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Aba "Agente Vendedor": resultado → análise → lista. Usa os filtros do dashboard (período,
 * campanha, filial) e os do agente; clicar num motivo, destino, segmento ou grupo aplica o filtro
 * e atualiza a aba toda, inclusive a lista.
 */
export function SalesAgentTab({ filters }: { filters: DashboardFilters }) {
    const [agent, setAgent] = useAgentFilters()
    const query = useSalesAgentDashboard(filters, agent)
    useSalesAgentRealtime()
    const filtered = hasAgentFilters(agent) || !sameDashboardFilters(filters, DEFAULT_DASHBOARD_FILTERS)
    // Filtros do dashboard e do agente numa gravação só da URL.
    const clear = () => clearUrlFilters([...Object.keys(DEFAULT_DASHBOARD_FILTERS), ...Object.keys(DEFAULT_AGENT_FILTERS)])
    // Clicar de novo no mesmo item tira o filtro.
    const toggle = <K extends keyof AgentFilters>(key: K, value: Exclude<AgentFilters[K], "">) => setAgent((current) => ({ ...current, [key]: current[key] === value ? "" : value }))

    return (
        <div className="space-y-3">
            <AgentFiltersBar values={agent} onChange={setAgent} />
            <TabContent query={query} label="a atuação do agente">
                {(data) =>
                    (data.totais.atendimentos?.valor ?? 0) === 0 ? (
                        <EmptyState
                            icon={Bot}
                            title="Nenhum atendimento no período"
                            description={filtered ? "Ajuste os filtros para ver outros atendimentos." : "Quando o agente atender, os atendimentos aparecem aqui."}
                            actionLabel={filtered ? "Limpar filtros" : undefined}
                            onAction={filtered ? clear : undefined}
                        />
                    ) : (
                        <AgentBody data={data} dashboard={filters} agent={agent} onToggle={toggle} />
                    )
                }
            </TabContent>
        </div>
    )
}

function AgentBody({ data, dashboard, agent, onToggle }: { data: SalesAgentDashboardDto; dashboard: DashboardFilters; agent: AgentFilters; onToggle: <K extends keyof AgentFilters>(key: K, value: Exclude<AgentFilters[K], "">) => void }) {
    return (
        <div className="space-y-3">
            <AgentKpis data={data} />
            <AgentFunnelBlock data={data} />
            <AgentEvolutionBlock data={data} />
            <AgentReasonsDestinationBlock data={data} filters={agent} onToggle={onToggle} />
            <AgentSegmentPlaysBlock data={data} filters={agent} onToggle={onToggle} />
            <AnimatePresence initial={false}>
                {data.grupos && (
                    <motion.div key="grupos" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }}>
                        <AgentGroupsBlock groups={data.grupos} filters={agent} onToggle={onToggle} />
                    </motion.div>
                )}
            </AnimatePresence>
            <AgentBranchTable data={data} />
            <AgentSessionsList dashboard={dashboard} agent={agent} />
        </div>
    )
}
