"use client"

import { Building2, Tags, UserCheck } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { urlFilterCodecs, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import type { CompanyBranchOption, CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { PURCHASE_TAG_LABELS, type PurchaseTag } from "../constants"
import { CustomFieldFilterGroups } from "@/features/custom-fields/components/filters/CustomFieldFilterGroups"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { BOLSAO_SELLER_FILTER, CLIENT_BOLSAO_LABEL } from "../utils/client-bolsao"
import { PurchaseStatusFilter } from "./PurchaseStatusFilter"
import { LastPurchasePeriodFilter } from "./LastPurchasePeriodFilter"
import { ClassificadorListFilters } from "@/features/classificador/components/ClassificadorListFilters"
import type { ClassificadorClassDto } from "@/features/classificador/types"
import { IMPORTANCE_LEVELS } from "@/features/client-importance/constants"
import { ImportanceFilter } from "@/features/client-importance/components/ImportanceFilter"

export { BOLSAO_SELLER_FILTER }

export interface ClientFiltersValues {
    busca: string
    filial: string[]
    vendedor: string[]
    compras: string[]
    /** Perfil de compra (tags): qualquer uma das escolhidas. */
    perfil: string[]
    /** Filtros por campo personalizado, codificados (`encodeFieldFilter`). */
    campos: string[]
    /** Agente Classificador (só aparecem com ele ligado). */
    classe: string[]
    recompra: string[]
    /** Importância do cliente (issue #87). */
    importancia: string[]
    /** Período da última compra, `AAAA-MM-DD`; vazio = sem limite. */
    compraDe: string
    compraAte: string
}

export const DEFAULT_CLIENT_FILTERS: ClientFiltersValues = { busca: "", filial: [], vendedor: [], compras: [], perfil: [], campos: [], classe: [], recompra: [], importancia: [], compraDe: "", compraAte: "" }

export const CLIENT_FILTER_SCHEMA: UrlFilterSchema<ClientFiltersValues> = {
    busca: urlFilterCodecs.string(),
    filial: urlFilterCodecs.strings(),
    vendedor: urlFilterCodecs.strings(),
    compras: urlFilterCodecs.strings(),
    perfil: urlFilterCodecs.strings(),
    campos: urlFilterCodecs.strings(),
    classe: urlFilterCodecs.strings(),
    recompra: urlFilterCodecs.strings(),
    importancia: urlFilterCodecs.strings<string>(IMPORTANCE_LEVELS),
    compraDe: urlFilterCodecs.string(),
    compraAte: urlFilterCodecs.string(),
}

interface ClientFiltersProps {
    values: ClientFiltersValues
    onChange: (values: ClientFiltersValues) => void
    onClear: () => void
    total: number
    branches: CompanyBranchOption[]
    members: CompanyMemberOption[]
    /** Empresa sem filiais: o filtro de filial some. */
    showBranch?: boolean
    /** Opção "Bolsão" (clientes sem vendedor) no filtro de vendedor: só com "Ver o Bolsão". */
    showBolsao?: boolean
    /** Empresa com ERP sincronizado: filtro de compras (sem ERP, ninguém tem compra registrada). */
    showPurchases?: boolean
    /** Nome da fonte da última compra (ex.: API de entrada), no rótulo do filtro. */
    purchasesSource?: string
    /** Alguma regra usa a faixa "Em risco"? Sem nenhuma, a opção some (padrão: aparece). */
    riskBand?: boolean
    /** Tags de perfil ligadas pela empresa (opções de "Perfil de compra"; sem nenhuma, o filtro some). */
    tagsAtivas?: readonly PurchaseTag[]
    /** Campos personalizados marcados como filtro: uma segunda linha de filtros. */
    fieldFilters?: CustomFieldDto[]
    /** Classes do Agente Classificador quando ligado (sem elas, os filtros Classe e Recompra somem). */
    classificadorClasses?: ClassificadorClassDto[] | null
}

/** Filtros da lista de clientes (na URL): busca, filial, vendedor ("Bolsão" incluso, com a permissão), compras (situação e período da última compra), importância e campos personalizados. */
export function ClientFilters({ values, onChange, onClear, total, branches, members, showBranch = true, showBolsao = true, showPurchases = false, purchasesSource, riskBand = true, tagsAtivas = [], fieldFilters = [], classificadorClasses = null }: ClientFiltersProps) {
    return (
        <ListFilters
            total={total}
            onClear={onClear}
            secondary={fieldFilters.length > 0 ? <CustomFieldFilterGroups fields={fieldFilters} value={values.campos} onChange={(campos) => onChange({ ...values, campos })} /> : undefined}
            search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Razão social, fantasia, documento, cidade ou celular..." }}
        >
            {showBranch && <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={branches.map((branch) => ({ value: branch.id, label: `${branch.codigo} · ${branch.nome}` }))}
                    selected={values.filial}
                    onSelect={(filial) => onChange({ ...values, filial })}
                    placeholder="Todas"
                    icon={Building2}
                    searchable
                    searchPlaceholder="Buscar filial..."
                />
            </FilterGroup>}
            <FilterGroup label="Vendedor" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={[...(showBolsao ? [{ value: BOLSAO_SELLER_FILTER, label: CLIENT_BOLSAO_LABEL }] : []), ...members.map((member) => ({ value: member.id, label: member.nome }))]}
                    selected={values.vendedor}
                    onSelect={(vendedor) => onChange({ ...values, vendedor })}
                    placeholder="Todos"
                    icon={UserCheck}
                    searchable
                    searchPlaceholder="Buscar vendedor..."
                />
            </FilterGroup>
            {showPurchases && <PurchaseStatusFilter selected={values.compras} onSelect={(compras) => onChange({ ...values, compras })} riskBand={riskBand} source={purchasesSource} />}
            {showPurchases && <LastPurchasePeriodFilter startDate={values.compraDe} endDate={values.compraAte} onChange={(range) => onChange({ ...values, ...range })} />}
            <ImportanceFilter selected={values.importancia} onSelect={(importancia) => onChange({ ...values, importancia })} />
            {showPurchases && tagsAtivas.length > 0 && (
                <FilterGroup label="Perfil de compra" className="min-w-[200px] flex-1">
                    <CadastroMultiSelect
                        options={tagsAtivas.map((tag) => ({ value: tag, label: PURCHASE_TAG_LABELS[tag] }))}
                        selected={values.perfil.filter((tag) => (tagsAtivas as readonly string[]).includes(tag))}
                        onSelect={(perfil) => onChange({ ...values, perfil })}
                        placeholder="Todos"
                        icon={Tags}
                    />
                </FilterGroup>
            )}
            {classificadorClasses && <ClassificadorListFilters classes={classificadorClasses} classe={values.classe} recompra={values.recompra} onChange={(patch) => onChange({ ...values, ...patch })} />}
        </ListFilters>
    )
}
