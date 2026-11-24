"use client"

import { AnimatePresence, motion } from "framer-motion"
import { UserCheck } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { AGENDA_VIEW_LABELS, AGENDA_VIEWS, type AgendaView } from "@/features/agenda/constants"
import { TASK_SITUATION_LABELS, TASK_SITUATIONS, type TaskSituation } from "../schemas"
import type { TaskFilters as TaskFiltersValues } from "../hooks/useTasks"

interface TaskFiltersProps {
    values: TaskFiltersValues
    onChange: (values: TaskFiltersValues) => void
    onClear: () => void
    total: number
    canSeeTeam: boolean
    members: CompanyMemberOption[]
}

const VIEW_OPTIONS = AGENDA_VIEWS.map((value) => ({ value, label: AGENDA_VIEW_LABELS[value] }))
const SITUATION_OPTIONS = TASK_SITUATIONS.map((value) => ({ value, label: TASK_SITUATION_LABELS[value] }))

/** Painel FILTROS das Tarefas (na URL): busca, Minha / Da equipe, vendedor (só na equipe) e situação. */
export function TaskFilters({ values, onChange, onClear, total, canSeeTeam, members }: TaskFiltersProps) {
    const team = values.visao === "equipe"
    return (
        <ListFilters total={total} onClear={onClear} search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Título da tarefa...", className: "min-w-[180px] flex-1" }}>
            {canSeeTeam && (
                <FilterGroup label="Tarefas" className="min-w-[180px] flex-1">
                    <OptionTabs<AgendaView>
                        aria-label="Tarefas"
                        options={VIEW_OPTIONS}
                        value={values.visao}
                        onChange={(visao) => onChange({ ...values, visao, vendedor: visao === "equipe" ? values.vendedor : [] })}
                        className="h-10 items-center"
                    />
                </FilterGroup>
            )}
            <AnimatePresence initial={false}>
                {team && (
                    <motion.div key="vendedor" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} transition={{ duration: 0.2 }} className="min-w-0 flex-1 overflow-hidden">
                        <FilterGroup label="Vendedor" className="min-w-[180px]">
                            <CadastroMultiSelect
                                options={members.map((member) => ({ value: member.id, label: member.nome }))}
                                selected={values.vendedor}
                                onSelect={(vendedor) => onChange({ ...values, vendedor })}
                                placeholder="Todos"
                                icon={UserCheck}
                                searchable
                                searchPlaceholder="Buscar vendedor..."
                            />
                        </FilterGroup>
                    </motion.div>
                )}
            </AnimatePresence>
            {/* A Situação nunca fica menor que as abas (ZC-40): desce para a linha de baixo; no celular, rola dentro da caixa. */}
            <FilterGroup label="Situação" className="min-w-0 flex-[2] sm:min-w-fit">
                <OptionTabs<TaskSituation>
                    aria-label="Situação"
                    options={SITUATION_OPTIONS}
                    value={values.situacao}
                    onChange={(situacao) => onChange({ ...values, situacao })}
                    className="h-10 items-center overflow-x-auto whitespace-nowrap"
                />
            </FilterGroup>
        </ListFilters>
    )
}
