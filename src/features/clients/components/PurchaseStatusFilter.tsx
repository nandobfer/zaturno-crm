"use client"

import { Activity } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { PURCHASE_STATUS_LABELS, PURCHASE_STATUSES } from "../constants"

const OPTIONS = PURCHASE_STATUSES.map((value) => ({ value, label: PURCHASE_STATUS_LABELS[value] }))

interface PurchaseStatusFilterProps {
    selected: string[]
    onSelect: (compras: string[]) => void
    /** Alguma regra usa a faixa "Em risco"? Sem nenhuma, a opção some (padrão: aparece). */
    riskBand?: boolean
    /** Nome da fonte da última compra (ex.: API de entrada), no rótulo. */
    source?: string
}

/** Filtro "Situação de compra" (várias opções) das listas de clientes: Clientes e Minha carteira. */
export function PurchaseStatusFilter({ selected, onSelect, riskBand = true, source }: PurchaseStatusFilterProps) {
    return (
        <FilterGroup label={source ? `Situação de compra (${source})` : "Situação de compra"} className="min-w-[220px] flex-1">
            <CadastroMultiSelect
                options={riskBand ? OPTIONS : OPTIONS.filter((option) => option.value !== "em_risco")}
                selected={riskBand ? selected : selected.filter((status) => status !== "em_risco")}
                onSelect={onSelect}
                placeholder="Todas"
                icon={Activity}
            />
        </FilterGroup>
    )
}
