"use client"

import { CircleDot } from "lucide-react"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { CAMPAIGN_STATUS_FILTERS, CAMPAIGN_STATUS_FILTER_LABEL, type CampaignStatusFilter } from "../../constants"
import type { CampaignListFilters } from "../../hooks/useCampaigns"

export const CAMPAIGN_FILTER_SCHEMA: UrlFilterSchema<CampaignListFilters> = {
    busca: urlFilterCodecs.string(),
    status: urlFilterCodecs.strings<CampaignStatusFilter>(CAMPAIGN_STATUS_FILTERS),
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
}

interface CampaignFiltersProps {
    values: CampaignListFilters
    onChange: (values: CampaignListFilters) => void
    onClear: () => void
    total: number
}

/** Filtros da lista de campanhas no padrão das listas (`ListFilters`), na URL: busca, status e período. */
export function CampaignFilters({ values, onChange, onClear, total }: CampaignFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Nome ou código (CMP-0001)..." }}
        >
            <FilterGroup label="Status" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={CAMPAIGN_STATUS_FILTERS.map((status) => ({ value: status, label: CAMPAIGN_STATUS_FILTER_LABEL[status] }))}
                    selected={values.status}
                    onSelect={(status) => onChange({ ...values, status: status as CampaignStatusFilter[] })}
                    placeholder="Todos"
                    icon={CircleDot}
                />
            </FilterGroup>
            <FilterGroup label="Período de criação" className="min-w-[200px] flex-1">
                <PresetDateRangeFilter startDate={values.de} endDate={values.ate} onChange={(range) => onChange({ ...values, de: range.startDate, ate: range.endDate })} emptyLabel="Qualquer data" />
            </FilterGroup>
        </ListFilters>
    )
}
