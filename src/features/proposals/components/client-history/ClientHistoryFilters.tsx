"use client"

import { ListChecks } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { HISTORY_CATEGORIES, HISTORY_CATEGORY_LABEL, HISTORY_STATUS_LABEL, HISTORY_STATUSES, type HistoryCategory, type HistoryFilters, type HistoryStatus } from "../../utils/client-history"

interface ClientHistoryFiltersProps {
    filters: HistoryFilters
    total: number
    /** Quem vê cotações e propostas tem o filtro Categoria. */
    showCategory: boolean
    /** "Canceladas" só com a configuração efetiva ligada. */
    showCancelled: boolean
    onChange: (patch: Partial<HistoryFilters>) => void
    onClear: () => void
}

/**
 * Filtros da tabela do histórico do cliente, no padrão das listas (`ListFilters`): Categoria, Status
 * (multiselect), Data de envio (sem envio, a de criação) e Data de vencimento, por período.
 */
export function ClientHistoryFilters({ filters, total, showCategory, showCancelled, onChange, onClear }: ClientHistoryFiltersProps) {
    const statuses = HISTORY_STATUSES.filter((status) => showCancelled || status !== "canceladas")
    return (
        <ListFilters total={total} onClear={onClear}>
            {showCategory && (
                <FilterGroup label="Categoria" className="min-w-[220px] flex-1">
                    <OptionTabs
                        aria-label="Categoria"
                        className="h-10 items-stretch"
                        value={filters.categoria}
                        onChange={(categoria) => onChange({ categoria: categoria as HistoryCategory })}
                        options={HISTORY_CATEGORIES.map((value) => ({ value, label: HISTORY_CATEGORY_LABEL[value] }))}
                    />
                </FilterGroup>
            )}
            <FilterGroup label="Status" className="min-w-[200px] flex-1">
                <CadastroMultiSelect
                    options={statuses.map((value) => ({ value, label: HISTORY_STATUS_LABEL[value] }))}
                    selected={filters.status}
                    onSelect={(status) => onChange({ status: status as HistoryStatus[] })}
                    placeholder="Todas"
                    icon={ListChecks}
                />
            </FilterGroup>
            <FilterGroup label="Data de envio" className="min-w-[200px] flex-1">
                <PresetDateRangeFilter startDate={filters.envioDe} endDate={filters.envioAte} onChange={(range) => onChange({ envioDe: range.startDate, envioAte: range.endDate })} emptyLabel="Qualquer data" />
            </FilterGroup>
            <FilterGroup label="Data de vencimento" className="min-w-[200px] flex-1">
                <PresetDateRangeFilter startDate={filters.vencDe} endDate={filters.vencAte} onChange={(range) => onChange({ vencDe: range.startDate, vencAte: range.endDate })} emptyLabel="Qualquer data" />
            </FilterGroup>
        </ListFilters>
    )
}
