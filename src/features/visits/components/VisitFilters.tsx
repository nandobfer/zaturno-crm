"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CircleDot, ClipboardCheck, UserCheck } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { AGENDA_VIEW_LABELS } from "@/features/agenda/constants"
import { VISIBLE_VISIT_STATUSES, VISIT_RESULT_LABELS, VISIT_RESULTS, VISIT_STATUS_LABELS, VISIT_VIEWS, type VisibleVisitStatus, type VisitResult, type VisitView } from "../constants"
import type { VisitUrlFilters } from "../hooks/useVisitFilters"

interface VisitFiltersProps {
    values: VisitUrlFilters
    onChange: (values: VisitUrlFilters) => void
    onClear: () => void
    total: number
    canSeeTeam: boolean
    members: CompanyMemberOption[]
}

const VIEW_OPTIONS = VISIT_VIEWS.map((value) => ({ value, label: AGENDA_VIEW_LABELS[value] }))
const RESULT_OPTIONS = VISIT_RESULTS.map((value) => ({ value, label: VISIT_RESULT_LABELS[value] }))
const STATUS_OPTIONS = VISIBLE_VISIT_STATUSES.map((value) => ({ value, label: VISIT_STATUS_LABELS[value] }))

/** Painel FILTROS da tela Visitas (na URL): período, resultado, status e, para o gerente, Minha / Da equipe e vendedor. */
export function VisitFilters({ values, onChange, onClear, total, canSeeTeam, members }: VisitFiltersProps) {
    const team = values.visao === "equipe"
    return (
        <ListFilters total={total} onClear={onClear}>
            {canSeeTeam && (
                <FilterGroup label="Visitas" className="min-w-[180px] flex-1">
                    <OptionTabs<VisitView> aria-label="Visitas" options={VIEW_OPTIONS} value={values.visao} onChange={(visao) => onChange({ ...values, visao, vendedor: visao === "equipe" ? values.vendedor : [] })} className="h-10 items-center" />
                </FilterGroup>
            )}
            <AnimatePresence initial={false}>
                {team && (
                    <motion.div key="vendedor" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} transition={{ duration: 0.2 }} className="min-w-0 flex-1 overflow-hidden">
                        <FilterGroup label="Vendedor" className="min-w-[180px]">
                            <CadastroMultiSelect options={members.map((member) => ({ value: member.id, label: member.nome }))} selected={values.vendedor} onSelect={(vendedor) => onChange({ ...values, vendedor })} placeholder="Todos" icon={UserCheck} searchable searchPlaceholder="Buscar vendedor..." />
                        </FilterGroup>
                    </motion.div>
                )}
            </AnimatePresence>
            <FilterGroup label="Período" className="min-w-[200px] flex-1">
                <PresetDateRangeFilter startDate={values.de} endDate={values.ate} onChange={(range) => onChange({ ...values, de: range.startDate ?? "", ate: range.endDate ?? "" })} emptyLabel="Todo o período" />
            </FilterGroup>
            <FilterGroup label="Resultado" className="min-w-[180px] flex-1">
                <CadastroMultiSelect options={RESULT_OPTIONS} selected={values.resultado} onSelect={(resultado) => onChange({ ...values, resultado: resultado as VisitResult[] })} placeholder="Todos" icon={ClipboardCheck} />
            </FilterGroup>
            <FilterGroup label="Status" className="min-w-[180px] flex-1">
                <CadastroMultiSelect options={STATUS_OPTIONS} selected={values.status} onSelect={(status) => onChange({ ...values, status: status as VisibleVisitStatus[] })} placeholder="Todos" icon={CircleDot} />
            </FilterGroup>
        </ListFilters>
    )
}
