"use client"

import { motion } from "framer-motion"
import { guideTarget } from "@/features/guides/catalog/targets"
import { cn } from "@/lib/utils"
import type { AiCostAgentDto, AiCostAgentId } from "../../costs"
import { CostValue } from "./CostValue"

/**
 * Uma linha por agente (ZC-63): tabela, efetivo, economia, chamadas, falhas e as médias. Clicar no agente filtra o
 * painel (e clicar de novo tira o filtro).
 */
export function AiCostAgentsTable({ agents, selected, onSelect }: { agents: readonly AiCostAgentDto[]; selected: AiCostAgentId | null; onSelect: (agent: AiCostAgentId | null) => void }) {
    return (
        <div className="overflow-x-auto rounded-lg border" {...guideTarget("ia.custos.agentes")}>
            <table className="w-full text-sm" aria-label="Custo por agente">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                        <th className="px-3 py-2 font-medium">Agente</th>
                        <th className="px-3 py-2 font-medium">Custo de tabela</th>
                        <th className="px-3 py-2 font-medium">Custo efetivo</th>
                        <th className="px-3 py-2 font-medium">Economia</th>
                        <th className="px-3 py-2 font-medium">Chamadas</th>
                        <th className="px-3 py-2 font-medium">Por chamada</th>
                        <th className="px-3 py-2 font-medium">Por dia (corrido)</th>
                        <th className="px-3 py-2 font-medium">Por dia com uso</th>
                    </tr>
                </thead>
                <tbody>
                    {agents.map((agent, index) => {
                        const active = selected === agent.key
                        return (
                            <motion.tr
                                key={agent.key}
                                layout="position"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.18, delay: index * 0.03 }}
                                aria-selected={active}
                                data-agent={agent.key}
                                className={cn("border-t align-top", active && "bg-selected")}
                            >
                                <th scope="row" className="px-3 py-2 text-left font-medium">
                                    <button type="button" aria-pressed={active} onClick={() => onSelect(active ? null : agent.key)} className="text-left underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                        {agent.label}
                                    </button>
                                </th>
                                <td className="px-3 py-2 tabular-nums">
                                    <CostValue usd={agent.listUsd} brl={agent.listBrl} partial={agent.partial} estimated={agent.estimated} />
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                    <CostValue usd={agent.effectiveUsd} brl={agent.effectiveBrl} partial={agent.partial} />
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                    <CostValue usd={agent.savingsUsd} brl={agent.savingsBrl} partial={agent.partial} />
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                    {agent.requests.toLocaleString("pt-BR")}
                                    {agent.failedRequests > 0 ? <span className="block text-xs text-muted-foreground">{agent.failedRequests.toLocaleString("pt-BR")} falha(s)</span> : null}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                    <CostValue usd={agent.perCall.effective.usd} brl={agent.perCall.effective.brl} />
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                    <CostValue usd={agent.perCalendarDay.effective.usd} brl={agent.perCalendarDay.effective.brl} />
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                    <CostValue usd={agent.perActiveDay.effective.usd} brl={agent.perActiveDay.effective.brl} />
                                </td>
                            </motion.tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}
