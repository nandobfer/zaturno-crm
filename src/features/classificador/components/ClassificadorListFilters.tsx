"use client"

import { Gem, RefreshCcw } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { NO_CLASS, NO_CLASS_LABEL, REPURCHASE_LABELS, REPURCHASE_STATUSES, type RepurchaseStatus } from "../constants"
import type { ClassificadorClassDto } from "../types"

interface ClassificadorListFiltersProps {
    classes: readonly ClassificadorClassDto[]
    classe: string[]
    recompra: string[]
    onChange: (patch: { classe?: string[]; recompra?: string[] }) => void
    /** Situações oferecidas (Oportunidades só tem Momento de recompra e Atrasado). */
    statuses?: readonly RepurchaseStatus[]
    /** Inclui "Sem classe" (listas de clientes); Oportunidades também. */
    withNoClass?: boolean
}

/** Filtros "Classe" e "Recompra" do Agente Classificador nas listas (Clientes, Minha carteira, Oportunidades). */
export function ClassificadorListFilters({ classes, classe, recompra, onChange, statuses = REPURCHASE_STATUSES, withNoClass = true }: ClassificadorListFiltersProps) {
    const classOptions = [...classes.map((item) => ({ value: item.id, label: item.nome })), ...(withNoClass ? [{ value: NO_CLASS, label: NO_CLASS_LABEL }] : [])]
    const known = new Set(classOptions.map((option) => option.value))
    return (
        <>
            <FilterGroup label="Classe" className="min-w-[160px] flex-1">
                <CadastroMultiSelect options={classOptions} selected={classe.filter((value) => known.has(value))} onSelect={(next) => onChange({ classe: next })} placeholder="Todas" icon={Gem} />
            </FilterGroup>
            <FilterGroup label="Recompra" className="min-w-[180px] flex-1">
                <CadastroMultiSelect
                    options={statuses.map((status) => ({ value: status, label: REPURCHASE_LABELS[status] }))}
                    selected={recompra.filter((value) => (statuses as readonly string[]).includes(value))}
                    onSelect={(next) => onChange({ recompra: next })}
                    placeholder="Todas"
                    icon={RefreshCcw}
                />
            </FilterGroup>
        </>
    )
}
