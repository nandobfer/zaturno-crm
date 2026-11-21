"use client"

import { Power } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import type { CompanyFiltersValues, CompanyStatus } from "../utils/company-filters"

interface CompanyFiltersProps {
    values: CompanyFiltersValues
    onChange: (values: CompanyFiltersValues) => void
    onClear: () => void
    total: number
}

const STATUS_OPTIONS: { value: CompanyStatus; label: string }[] = [
    { value: "ativa", label: "Ativas" },
    { value: "inativa", label: "Inativas" },
]

/** Filtros do hub da administração (#12): busca por nome ou identificador (wrapper) + Status. */
export function CompanyFilters({ values, onChange, onClear, total }: CompanyFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.search, onChange: (search) => onChange({ ...values, search }), label: "Nome ou identificador", placeholder: "Buscar por nome ou /identificador..." }}
        >
            <FilterGroup label="Status" className="min-w-[150px] flex-1">
                <CadastroMultiSelect
                    options={STATUS_OPTIONS}
                    selected={values.status}
                    onSelect={(status) => onChange({ ...values, status: status as CompanyStatus[] })}
                    placeholder="Todas"
                    icon={Power}
                    renderLabel={(option) => <StatusPill active={option.value === "ativa"} activeLabel="Ativa" inactiveLabel="Inativa" />}
                />
            </FilterGroup>
        </ListFilters>
    )
}
