"use client"

import { BadgePercent, Building2, CircleDot, Tags, Warehouse } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { CustomFieldFilterGroups } from "@/features/custom-fields/components/filters/CustomFieldFilterGroups"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { UFS } from "@/lib/constants/ufs"
import { ALL_UFS } from "../../pricing"
import { PRODUCT_SORTS, type ProductSort } from "../../schemas"
import type { ProductFilters as ProductFiltersValues } from "../../hooks/useProducts"
import type { ProductView } from "../../hooks/useProductView"
import { UfPricePicker } from "./UfPricePicker"
import { STOCK_FILTER_STATUSES, STOCK_STATUS_LABELS, type StockFilterStatus } from "@/features/stock/constants"
import type { StockBranchRef } from "@/features/stock/types"

export const DEFAULT_PRODUCT_FILTERS: ProductFiltersValues = {
    busca: "",
    categoria: [],
    situacao: [],
    oferta: "",
    uf: ALL_UFS,
    ordem: "nome",
    campos: [],
    estoqueFilial: "",
    estoque: [],
}

export const PRODUCT_FILTER_SCHEMA: UrlFilterSchema<ProductFiltersValues> = {
    busca: urlFilterCodecs.string(),
    categoria: urlFilterCodecs.strings(),
    situacao: urlFilterCodecs.strings<"ativo" | "inativo">(["ativo", "inativo"]),
    oferta: urlFilterCodecs.string(),
    uf: urlFilterCodecs.string([ALL_UFS, ...UFS]),
    ordem: urlFilterCodecs.string<ProductSort>(PRODUCT_SORTS),
    campos: urlFilterCodecs.strings(),
    estoqueFilial: urlFilterCodecs.string(),
    estoque: urlFilterCodecs.strings<StockFilterStatus>(STOCK_FILTER_STATUSES),
}

const STOCK_OPTIONS = STOCK_FILTER_STATUSES.map((value) => ({ value, label: STOCK_STATUS_LABELS[value] }))

const SORTS: Array<{ value: ProductSort; label: string }> = [
    { value: "nome", label: "Nome" },
    { value: "preco_asc", label: "Menor preço" },
    { value: "preco_desc", label: "Maior preço" },
    { value: "atualizado", label: "Recentes" },
]

const VIEWS: Array<{ value: ProductView; label: string }> = [
    { value: "cards", label: "Cards" },
    { value: "lista", label: "Lista" },
]

const SITUATIONS = [
    { value: "ativo", label: "Ativos" },
    { value: "inativo", label: "Inativos" },
]

interface ProductFiltersProps {
    values: ProductFiltersValues
    onChange: (values: ProductFiltersValues) => void
    onClear: () => void
    total: number
    categorias: string[]
    /** Campos personalizados marcados como filtro: uma segunda linha de filtros (quebra quando não cabe). */
    fieldFilters?: CustomFieldDto[]
    /** UFs com preço próprio em algum produto (primeiro na escolha do preço). */
    ufsComPreco: string[]
    /** Cards ou Lista (preferência do navegador, fora da URL). */
    view: ProductView
    onViewChange: (view: ProductView) => void
    /** Com estoque (issue #116): a filial da coluna Disponível e as opções. `null` = sem filtros de estoque. */
    estoque?: { filialId: string | null; filiais: StockBranchRef[] } | null
}

/**
 * Filtros dos produtos no padrão das listas (`ListFilters`), na URL: busca, categoria, situação,
 * oferta vigente e campos personalizados; no mesmo cartão, a UF do preço exibido e, na linha
 * própria do fim, Ordenar e Cards/Lista (não tiram produto da lista: "Limpar" não mexe neles).
 */
export function ProductFilters({ values, onChange, onClear, total, categorias, fieldFilters = [], ufsComPreco, view, onViewChange, estoque = null }: ProductFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Nome, SKU, categoria ou descrição..." }}
            secondary={fieldFilters.length > 0 ? <CustomFieldFilterGroups fields={fieldFilters} value={values.campos} onChange={(campos) => onChange({ ...values, campos })} /> : undefined}
            display={{
                sort: { value: values.ordem, options: SORTS, onChange: (ordem: ProductSort) => onChange({ ...values, ordem }) },
                view: { value: view, options: VIEWS, onChange: onViewChange },
            }}
        >
            <FilterGroup label="Categoria" className="min-w-[160px] flex-1">
                <CadastroMultiSelect options={categorias.map((categoria) => ({ value: categoria, label: categoria }))} selected={values.categoria} onSelect={(categoria) => onChange({ ...values, categoria })} placeholder="Todas" icon={Tags} searchable searchPlaceholder="Buscar categoria..." />
            </FilterGroup>
            <FilterGroup label="Situação" className="min-w-[140px] flex-1">
                <CadastroMultiSelect options={SITUATIONS} selected={values.situacao} onSelect={(situacao) => onChange({ ...values, situacao: situacao as ProductFiltersValues["situacao"] })} placeholder="Todos" icon={CircleDot} />
            </FilterGroup>
            <FilterGroup label="Preço da UF" className="min-w-[180px] flex-1">
                <UfPricePicker value={values.uf} ufsComPreco={ufsComPreco} onChange={(uf) => onChange({ ...values, uf })} />
            </FilterGroup>
            <FilterGroup label="Oferta" className="min-w-[160px] flex-1">
                <CadastroMultiSelect options={[{ value: "vigente", label: "Com oferta vigente" }]} selected={values.oferta ? [values.oferta] : []} onSelect={(selected) => onChange({ ...values, oferta: selected.includes("vigente") ? "vigente" : "" })} placeholder="Todos" icon={BadgePercent} />
            </FilterGroup>
            {estoque && estoque.filiais.length > 0 && (
                <>
                    <FilterGroup label="Filial do estoque" className="min-w-[180px] flex-1">
                        <CadastroMultiSelect
                            options={estoque.filiais.map((filial) => ({ value: filial.id, label: filial.nome }))}
                            selected={estoque.filialId ? [estoque.filialId] : []}
                            // Uma filial só: a última escolhida substitui a anterior.
                            onSelect={(selected) => onChange({ ...values, estoqueFilial: selected.filter((id) => id !== estoque.filialId).at(-1) ?? estoque.filialId ?? "" })}
                            placeholder="Escolha a filial"
                            icon={Building2}
                            searchable
                            searchPlaceholder="Buscar filial..."
                        />
                    </FilterGroup>
                    <FilterGroup label="Estoque" className="min-w-[160px] flex-1">
                        <CadastroMultiSelect options={STOCK_OPTIONS} selected={values.estoque} onSelect={(selected) => onChange({ ...values, estoque: selected as StockFilterStatus[] })} placeholder="Todos" icon={Warehouse} />
                    </FilterGroup>
                </>
            )}
        </ListFilters>
    )
}
