"use client"

import { AnimatePresence, motion } from "framer-motion"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FilterSelect } from "@/components/ui/filter-select"
import { HANDOFF_REASON_LABELS, HANDOFF_REASONS, SEGMENT_LABELS, SEGMENTS } from "@/features/sales-agent/constants"
import { DEFAULT_AGENT_FILTERS, hasAgentFilters, type AgentFilters } from "../../hooks/useSalesAgentDashboard"

export const DESTINATION_LABELS = { vendedor: "Vendedor", bolsao: "Bolsão" } as const
export const GROUP_LABELS = { jogadas: "Com jogadas", controle: "Controle" } as const
export const QUOTE_FILTER_LABELS = { com: "Com cotação", sem: "Sem cotação" } as const

const options = <T extends string>(labels: Record<T, string>) => (Object.entries(labels) as Array<[T, string]>).map(([value, label]) => ({ value, label }))

/** Filtros próprios do agente (somam-se aos do dashboard e valem para todos os blocos). */
export function AgentFiltersBar({ values, onChange }: { values: AgentFilters; onChange: (values: AgentFilters) => void }) {
    const set = <K extends keyof AgentFilters>(key: K) => (value: AgentFilters[K]) => onChange({ ...values, [key]: value })
    return (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-2" role="group" aria-label="Filtros do Agente Atendente">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                <FilterSelect label="Motivo" value={values.motivo} options={HANDOFF_REASONS.map((reason) => ({ value: reason, label: HANDOFF_REASON_LABELS[reason] }))} onChange={set("motivo")} />
                <FilterSelect label="Destino" value={values.destino} options={options(DESTINATION_LABELS)} onChange={set("destino")} />
                <FilterSelect label="Cotação" value={values.cotacao} options={options(QUOTE_FILTER_LABELS)} onChange={set("cotacao")} />
                <FilterSelect label="Segmento" value={values.segmento} options={SEGMENTS.map((segment) => ({ value: segment, label: SEGMENT_LABELS[segment] }))} onChange={set("segmento")} />
                <FilterSelect label="Grupo" value={values.grupo} options={options(GROUP_LABELS)} onChange={set("grupo")} />
            </div>
            <AnimatePresence initial={false}>
                {hasAgentFilters(values) && (
                    <motion.div key="limpar" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.15 }}>
                        <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={() => onChange(DEFAULT_AGENT_FILTERS)}>
                            <X className="mr-1 h-3.5 w-3.5" aria-hidden /> Limpar filtros do agente
                        </Button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
