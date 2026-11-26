"use client"

import { BellRing, Building2, MapPin, UserCheck } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { PurchaseStatusFilter } from "@/features/clients/components/PurchaseStatusFilter"
import { PORTFOLIO_ALERT_LABELS } from "@/features/portfolio/constants"
import type { PortfoliosClientsFilters } from "../../hooks/usePortfolios"
import { ProductPurchaseFilter } from "./ProductPurchaseFilter"

interface PortfolioClientsFiltersProps {
    values: PortfoliosClientsFilters
    onChange: (values: PortfoliosClientsFilters) => void
    onClear: () => void
    total: number
    sellers: Array<{ id: string; nome: string }>
    branches: Array<{ id: string; nome: string }>
    cities: string[]
    /** "Sem vendedor": só com "Ver o Bolsão". */
    canSeeUnassigned: boolean
    riskBand: boolean
    /** "Perto de voltar ao Bolsão": só com a Devolução ao Bolsão ligada. */
    showReturnAlert: boolean
    /** "Comprou o produto": motivo quando o histórico de compras está fora do ar (`null` = disponível). */
    purchaseHistoryReason: string | null
}

/** Painel FILTROS da aba Clientes da tela Carteiras (na URL): busca, vendedor, filial, cidade, situação de compra, alerta e "Comprou o produto". */
export function PortfolioClientsFilters({ values, onChange, onClear, total, sellers, branches, cities, canSeeUnassigned, riskBand, showReturnAlert, purchaseHistoryReason }: PortfolioClientsFiltersProps) {
    const sellerOptions = [...(canSeeUnassigned ? [{ value: "sem", label: "Sem vendedor" }] : []), ...sellers.map((seller) => ({ value: seller.id, label: seller.nome }))]
    return (
        <ListFilters total={total} onClear={onClear} search={{ value: values.busca, onChange: (busca) => onChange({ ...values, busca }), placeholder: "Nome, CNPJ/CPF, cidade ou celular..." }}>
            <FilterGroup label="Vendedor" className="min-w-[180px] flex-1">
                <CadastroMultiSelect options={sellerOptions} selected={values.vendedor} onSelect={(vendedor) => onChange({ ...values, vendedor })} placeholder="Todos" icon={UserCheck} searchable searchPlaceholder="Buscar vendedor..." />
            </FilterGroup>
            {branches.length > 0 && (
                <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                    <CadastroMultiSelect
                        options={branches.map((branch) => ({ value: branch.id, label: branch.nome }))}
                        selected={values.filial}
                        onSelect={(filial) => onChange({ ...values, filial })}
                        placeholder="Todas"
                        icon={Building2}
                        searchable
                        searchPlaceholder="Buscar filial..."
                    />
                </FilterGroup>
            )}
            <FilterGroup label="Cidade" className="min-w-[180px] flex-1">
                <CadastroMultiSelect options={cities.map((city) => ({ value: city, label: city }))} selected={values.cidade} onSelect={(cidade) => onChange({ ...values, cidade })} placeholder="Todas" icon={MapPin} searchable searchPlaceholder="Buscar cidade..." />
            </FilterGroup>
            <PurchaseStatusFilter selected={values.compras} onSelect={(compras) => onChange({ ...values, compras })} riskBand={riskBand} />
            {showReturnAlert && (
                <FilterGroup label="Alerta" className="min-w-[200px] flex-1">
                    <CadastroMultiSelect options={[{ value: "perto_bolsao", label: PORTFOLIO_ALERT_LABELS.perto_bolsao }]} selected={values.alerta} onSelect={(alerta) => onChange({ ...values, alerta })} placeholder="Todos" icon={BellRing} />
                </FilterGroup>
            )}
            <ProductPurchaseFilter produtos={values.produtos} meses={values.meses} onChange={(next) => onChange({ ...values, ...next })} disabledReason={purchaseHistoryReason} />
        </ListFilters>
    )
}
