"use client"

import { useMemo } from "react"
import { ChevronDown, MapPin } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { SearchPicker } from "@/components/crm/search-picker"
import { normalizeText, UF_OPTIONS } from "@/lib/constants/ufs"
import { ALL_UFS } from "../../pricing"

interface UfOption {
    sigla: string
    nome: string
    propria: boolean
}

interface UfPricePickerProps {
    /** UF do preço exibido (`*` = Todas as UFs). */
    value: string
    /** UFs com preço próprio em algum produto (vêm primeiro). */
    ufsComPreco: string[]
    onChange: (uf: string) => void
}

/** Sigla pelo começo ("pr" → PR) ou nome por trecho, sem acento ("parana" → Paraná). */
const filterUfs = (items: readonly UfOption[], term: string) => {
    const query = normalizeText(term)
    return items.filter((item) => item.sigla.toLowerCase().startsWith(query) || normalizeText(item.nome).includes(query))
}

/** Escolha da UF do preço exibido na lista de produtos (`SearchPicker`: 28 opções, com busca). */
export function UfPricePicker({ value, ufsComPreco, onChange }: UfPricePickerProps) {
    const items = useMemo<UfOption[]>(
        () => [
            { sigla: ALL_UFS, nome: "Todas as UFs", propria: false },
            ...UF_OPTIONS.filter((option) => ufsComPreco.includes(option.sigla)).map((option) => ({ ...option, propria: true })),
            ...UF_OPTIONS.filter((option) => !ufsComPreco.includes(option.sigla)).map((option) => ({ ...option, propria: false })),
        ],
        [ufsComPreco],
    )
    const current = items.find((item) => item.sigla === value)
    return (
        <SearchPicker<UfOption>
            trigger={
                <Button aria-label="Preço da UF" fullWidth className="h-10 justify-start gap-2 px-3 font-normal [&>span:first-child]:w-full">
                    <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex-1 truncate text-left">{!current || current.sigla === ALL_UFS ? "Todas as UFs" : `${current.sigla} · ${current.nome}`}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Button>
            }
            items={items}
            getKey={(item) => item.sigla}
            filterItems={filterUfs}
            onPick={(item) => onChange(item.sigla)}
            renderItem={(item) => (
                <span className="flex flex-1 items-center justify-between gap-2">
                    <span className="truncate">{item.sigla === ALL_UFS ? item.nome : `${item.sigla} · ${item.nome}`}</span>
                    {item.propria && <span className="shrink-0 text-[11px] text-muted-foreground">com preço próprio</span>}
                </span>
            )}
            matchTriggerWidth
            placeholder="Buscar UF ou estado..."
            searchLabel="Buscar UF"
            listLabel="UFs"
            emptyText="Nenhuma UF"
            emptySearchText="Nenhuma UF encontrada"
        />
    )
}
