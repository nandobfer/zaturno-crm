"use client"

import { Gem } from "lucide-react"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { IMPORTANCE_LABELS, IMPORTANCE_LEVELS } from "../constants"

const OPTIONS = IMPORTANCE_LEVELS.map((value) => ({ value, label: IMPORTANCE_LABELS[value] }))

/** Filtro "Importância" (várias opções) de Clientes e da Minha carteira (issue #87). */
export function ImportanceFilter({ selected, onSelect }: { selected: string[]; onSelect: (importancia: string[]) => void }) {
    return (
        <FilterGroup label="Importância" className="min-w-[200px] flex-1">
            <CadastroMultiSelect options={OPTIONS} selected={selected} onSelect={onSelect} placeholder="Todas" icon={Gem} />
        </FilterGroup>
    )
}
