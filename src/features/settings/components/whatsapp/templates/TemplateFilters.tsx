"use client"

import { CircleDot, Tag } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { TemplateStatusDto, WhatsAppTemplateDto } from "../../../types"
import { FILTER_STATUSES, TEMPLATE_CATEGORY_LABEL, TEMPLATE_STATUS_LABEL } from "../../../utils/template-format"

type Category = WhatsAppTemplateDto["category"]
const CATEGORIES: readonly Category[] = ["MARKETING", "UTILITY", "AUTHENTICATION"]

export interface TemplateListFilters {
    busca: string
    status: TemplateStatusDto[]
    categoria: Category[]
}

export const DEFAULT_TEMPLATE_FILTERS: TemplateListFilters = { busca: "", status: [], categoria: [] }

export const TEMPLATE_FILTER_SCHEMA: UrlFilterSchema<TemplateListFilters> = {
    busca: urlFilterCodecs.string(),
    status: urlFilterCodecs.strings<TemplateStatusDto>(FILTER_STATUSES),
    categoria: urlFilterCodecs.strings<Category>(CATEGORIES),
}

interface TemplateFiltersProps {
    values: TemplateListFilters
    onChange: (values: TemplateListFilters) => void
    onClear: () => void
    total: number
    /** Sem filtro de status (lista só de aprovados, como na campanha). */
    showStatus?: boolean
}

/** Filtros da lista de templates no padrão das listas (`ListFilters`), na URL: busca, status e categoria. */
export function TemplateFilters({ values, onChange, onClear, total, showStatus = true }: TemplateFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Nome ou texto do template..." }}
        >
            {showStatus && (
                <FilterGroup label="Status" className="min-w-[150px] flex-1">
                    <CadastroMultiSelect
                        options={FILTER_STATUSES.map((status) => ({ value: status, label: TEMPLATE_STATUS_LABEL[status] }))}
                        selected={values.status}
                        onSelect={(status) => onChange({ ...values, status: status as TemplateStatusDto[] })}
                        placeholder="Todos"
                        icon={CircleDot}
                    />
                </FilterGroup>
            )}
            <FilterGroup label="Categoria" className="min-w-[150px] flex-1">
                <CadastroMultiSelect
                    options={(showStatus ? CATEGORIES : CATEGORIES.filter((category) => category !== "AUTHENTICATION")).map((category) => ({ value: category, label: TEMPLATE_CATEGORY_LABEL[category] }))}
                    selected={values.categoria}
                    onSelect={(categoria) => onChange({ ...values, categoria: categoria as Category[] })}
                    placeholder="Todas"
                    icon={Tag}
                />
            </FilterGroup>
        </ListFilters>
    )
}
