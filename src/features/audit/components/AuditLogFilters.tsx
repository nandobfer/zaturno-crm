"use client"

import { Activity, Building2, Database, UserRound } from "lucide-react"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { AUDIT_ACTIONS, AUDIT_ENTITY_CONFIG } from "../constants"
import type { AuditLogFiltersValues } from "../utils/audit-filters"
import { ActionChip, EntityChip } from "./AuditLogChips"

interface Option {
    value: string
    label: string
}

interface AuditLogFiltersProps {
    values: AuditLogFiltersValues
    onChange: (values: AuditLogFiltersValues) => void
    onClear: () => void
    total: number
    users: Option[]
    companies: Option[]
}

const ACTION_OPTIONS: Option[] = AUDIT_ACTIONS.map((action) => ({ value: action, label: action }))
const ENTITY_OPTIONS: Option[] = Object.entries(AUDIT_ENTITY_CONFIG).map(([value, config]) => ({ value, label: config.label }))

/** Filtros da trilha (padrão Smart Desk): Período, Usuários, Ação, Entidade + Empresa. */
export function AuditLogFilters({ values, onChange, onClear, total, users, companies }: AuditLogFiltersProps) {
    return (
        <ListFilters total={total} onClear={onClear}>
            <FilterGroup label="Período" className="min-w-[200px] flex-1">
                <PresetDateRangeFilter
                    startDate={values.de}
                    endDate={values.ate}
                    onChange={({ startDate, endDate }) => onChange({ ...values, de: startDate, ate: endDate })}
                    emptyLabel="Todo o período"
                />
            </FilterGroup>
            <FilterGroup label="Usuários" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={users}
                    selected={values.usuarios}
                    onSelect={(usuarios) => onChange({ ...values, usuarios })}
                    placeholder="Todos"
                    icon={UserRound}
                    searchable
                    searchPlaceholder="Buscar usuário..."
                />
            </FilterGroup>
            <FilterGroup label="Ação" className="min-w-[150px] flex-1">
                <CadastroMultiSelect
                    options={ACTION_OPTIONS}
                    selected={values.acoes}
                    onSelect={(acoes) => onChange({ ...values, acoes: acoes as AuditLogFiltersValues["acoes"] })}
                    placeholder="Todas"
                    icon={Activity}
                    renderLabel={(option) => <ActionChip action={option.value} />}
                />
            </FilterGroup>
            <FilterGroup label="Entidade" className="min-w-[150px] flex-1">
                <CadastroMultiSelect
                    options={ENTITY_OPTIONS}
                    selected={values.entidades}
                    onSelect={(entidades) => onChange({ ...values, entidades })}
                    placeholder="Todas"
                    icon={Database}
                    renderLabel={(option) => <EntityChip entity={option.value} />}
                />
            </FilterGroup>
            <FilterGroup label="Empresa" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={companies}
                    selected={values.empresas}
                    onSelect={(empresas) => onChange({ ...values, empresas })}
                    placeholder="Todas"
                    icon={Building2}
                    searchable
                    searchPlaceholder="Buscar empresa..."
                />
            </FilterGroup>
        </ListFilters>
    )
}
