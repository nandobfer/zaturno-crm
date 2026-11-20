"use client"

import { CircleDot } from "lucide-react"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { OFFER_SITUATIONS, type OfferSituation } from "../constants"
import type { OfferFilters as OfferFiltersValues } from "../hooks/useOffers"

export const DEFAULT_OFFER_FILTERS: OfferFiltersValues = {
    busca: "",
    situacao: [],
    produto: "",
    de: "",
    ate: "",
}

export const OFFER_FILTER_SCHEMA: UrlFilterSchema<OfferFiltersValues> = {
    busca: urlFilterCodecs.string(),
    situacao: urlFilterCodecs.strings<OfferSituation>(OFFER_SITUATIONS),
    produto: urlFilterCodecs.string(),
    de: urlFilterCodecs.string(),
    ate: urlFilterCodecs.string(),
}

const SITUATION_LABEL: Record<OfferSituation, string> = {
    vigente: "Vigentes",
    agendada: "Agendadas",
    inativa: "Inativas",
    encerrada: "Encerradas",
}

interface OfferFiltersProps {
    values: OfferFiltersValues
    onChange: (values: OfferFiltersValues) => void
    onClear: () => void
    total: number
}

/** Filtros das ofertas no padrão das listas (`ListFilters`), na URL: busca, situação e vigência. */
export function OfferFilters({ values, onChange, onClear, total }: OfferFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{
                value: values.busca,
                onChange: (busca) => onChange({ ...values, busca }),
                placeholder: "Nome, código, produto ou SKU...",
            }}
        >
            <FilterGroup label="Situação" className="min-w-[160px] flex-1">
                <CadastroMultiSelect
                    options={OFFER_SITUATIONS.map((situacao) => ({
                        value: situacao,
                        label: SITUATION_LABEL[situacao],
                    }))}
                    selected={values.situacao}
                    onSelect={(situacao) => onChange({ ...values, situacao: situacao as OfferSituation[] })}
                    placeholder="Todas"
                    icon={CircleDot}
                />
            </FilterGroup>
            <FilterGroup label="Período de vigência" className="min-w-[200px] flex-1">
                <PresetDateRangeFilter startDate={values.de} endDate={values.ate} onChange={(range) => onChange({ ...values, de: range.startDate, ate: range.endDate })} emptyLabel="Qualquer data" />
            </FilterGroup>
        </ListFilters>
    )
}
