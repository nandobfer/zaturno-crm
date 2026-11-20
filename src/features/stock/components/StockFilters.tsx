"use client"

import { Building2, CircleDot, Tags } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { STOCK_STATUS_LABELS, STOCK_STATUSES, type StockStatus } from "../constants"
import type { StockFilters as StockFiltersValues } from "../hooks/useStock"
import type { StockBranchRef } from "../types"

export const DEFAULT_STOCK_FILTERS: StockFiltersValues = { busca: "", filial: [], categoria: [], situacao: [] }

export const STOCK_FILTER_SCHEMA: UrlFilterSchema<StockFiltersValues> = {
    busca: urlFilterCodecs.string(),
    filial: urlFilterCodecs.strings(),
    categoria: urlFilterCodecs.strings(),
    situacao: urlFilterCodecs.strings<StockStatus>(STOCK_STATUSES),
}

const SITUATIONS = STOCK_STATUSES.map((value) => ({ value, label: STOCK_STATUS_LABELS[value] }))

interface StockFiltersProps {
    values: StockFiltersValues
    onChange: (values: StockFiltersValues) => void
    onClear: () => void
    total: number
    filiais: StockBranchRef[]
    categorias: string[]
}

/** Filtros da tela Estoque, no link da página: busca por nome ou código, filiais (colunas), categoria e situação. */
export function StockFilters({ values, onChange, onClear, total, filiais, categorias }: StockFiltersProps) {
    return (
        <ListFilters total={total} onClear={onClear} search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Nome ou código do produto..." }}>
            <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                <CadastroMultiSelect options={filiais.map((filial) => ({ value: filial.id, label: filial.nome }))} selected={values.filial} onSelect={(filial) => onChange({ ...values, filial })} placeholder="Todas" icon={Building2} searchable searchPlaceholder="Buscar filial..." />
            </FilterGroup>
            <FilterGroup label="Categoria" className="min-w-[160px] flex-1">
                <CadastroMultiSelect options={categorias.map((categoria) => ({ value: categoria, label: categoria }))} selected={values.categoria} onSelect={(categoria) => onChange({ ...values, categoria })} placeholder="Todas" icon={Tags} searchable searchPlaceholder="Buscar categoria..." />
            </FilterGroup>
            <FilterGroup label="Situação" className="min-w-[160px] flex-1">
                <CadastroMultiSelect options={SITUATIONS} selected={values.situacao} onSelect={(situacao) => onChange({ ...values, situacao: situacao as StockStatus[] })} placeholder="Todas" icon={CircleDot} />
            </FilterGroup>
        </ListFilters>
    )
}
