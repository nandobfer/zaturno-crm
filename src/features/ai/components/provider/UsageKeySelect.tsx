"use client"

import { Select } from "@/components/zaturno/select"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import type { UsageKeyOption } from "../../usage-key-filter"

interface UsageKeySelectProps {
    value: string
    options: readonly UsageKeyOption[]
    onChange: (value: string) => void
    loading?: boolean
}

/** Filtro "Chave de API" da aba Consumo de um provedor de IA (ao lado do período, no padrão de filtros). */
export function UsageKeySelect({ value, options, onChange, loading = false }: UsageKeySelectProps) {
    return (
        <FilterGroup label="Chave de API">
            <Select id="ai-usage-key" label="Chave de API" isLabelHidden value={value} onValueChange={onChange} options={[...options]} isLoading={loading} loadingLabel="Carregando chaves" />
        </FilterGroup>
    )
}
