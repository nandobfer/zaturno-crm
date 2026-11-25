"use client"

import { ChevronDown, Smartphone } from "lucide-react"
import { Lozenge } from "@/components/zaturno/lozenge"
import { SearchPicker } from "@/components/crm/search-picker"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"

type Option = Pick<WhatsAppNumberDto, "id" | "titulo" | "displayPhoneNumber" | "ativo">

const ALL: Option = { id: "", titulo: "Todos os números", displayPhoneNumber: null, ativo: true }

interface CostNumberFilterProps {
    numbers: readonly Option[]
    /** `""` = todos os números cadastrados (ativos e inativos). */
    value: string
    onChange: (numberId: string) => void
}

/** Filtro "Número" da aba Custos (ZC-45): busca entre os números cadastrados; começa vazio, e vazio é todos. */
export function CostNumberFilter({ numbers, value, onChange }: CostNumberFilterProps) {
    const selected = numbers.find((number) => number.id === value) ?? null
    return (
        <FilterGroup label="Número">
            <SearchPicker<Option>
                trigger={
                    <button type="button" className="flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-left text-sm" aria-label="Número">
                        <span className="flex min-w-0 items-center gap-1.5 truncate">
                            <Smartphone className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                            {selected ? selected.titulo : <span className="text-muted-foreground">Todos os números</span>}
                        </span>
                        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
                    </button>
                }
                items={[ALL, ...numbers]}
                getKey={(item) => item.id || "todos"}
                searchKeys={["titulo", "displayPhoneNumber"]}
                renderItem={(item) => (
                    <span className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate">
                            {item.titulo}
                            {item.displayPhoneNumber && item.displayPhoneNumber !== item.titulo && <span className="text-muted-foreground"> · {item.displayPhoneNumber}</span>}
                        </span>
                        {!item.ativo && <Lozenge>Inativo</Lozenge>}
                    </span>
                )}
                onPick={(item) => onChange(item.id)}
                searchLabel="Buscar número"
                listLabel="Números de WhatsApp"
                emptyText="Nenhum número cadastrado"
                emptySearchText="Nenhum número encontrado"
                matchTriggerWidth
            />
        </FilterGroup>
    )
}
