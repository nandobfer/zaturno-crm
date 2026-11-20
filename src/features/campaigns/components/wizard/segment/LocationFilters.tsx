"use client"

import { useState, type ReactNode } from "react"
import { ChipInput } from "@/components/crm/chip-input"
import { Label } from "@/components/zaturno/field"
import { MultiAutocomplete, type AutocompleteOption } from "@/components/crm/multi-autocomplete"
import { UF_OPTIONS } from "@/lib/constants/ufs"
import { useCitySuggestions } from "../../../hooks/useCitySuggestions"
import type { SegmentInput } from "../../../schemas"

type Filters = SegmentInput["filtros"]

const UF_AUTOCOMPLETE: AutocompleteOption[] = UF_OPTIONS.map((uf) => ({ value: uf.sigla, label: `${uf.sigla} — ${uf.nome}` }))

interface LocationFiltersProps {
    value: Filters
    onChange: (patch: Partial<Filters>) => void
    /** Filiais (só na campanha). */
    branches?: ReactNode
    disabled?: boolean
}

/** Grupo "Localização": filiais (na campanha), UF e cidades — só cidades que existem na base (#197). */
export function LocationFilters({ value, onChange, branches, disabled }: LocationFiltersProps) {
    const [cityQuery, setCityQuery] = useState("")
    const cities = useCitySuggestions(cityQuery, value.ufs ?? [], !disabled)
    const citySuggestions = (cities.data ?? []).map((city) => ({
        value: city.cidade,
        label: `${city.cidade} — ${city.uf}`,
        description: `${city.clientes.toLocaleString("pt-BR")} cliente${city.clientes === 1 ? "" : "s"}`,
    }))
    return (
        <>
            {branches}
            <div className="space-y-1.5">
                <Label htmlFor="segment-ufs">UF</Label>
                <MultiAutocomplete id="segment-ufs" options={UF_AUTOCOMPLETE} value={value.ufs ?? []} onChange={(ufs) => onChange({ ufs })} placeholder="Buscar estado…" chipLabel={(option) => option.value} disabled={disabled} />
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="segment-cities">Cidades</Label>
                <ChipInput
                    id="segment-cities"
                    value={value.cidades ?? []}
                    onChange={(cidades) => onChange({ cidades })}
                    onQueryChange={setCityQuery}
                    suggestions={citySuggestions}
                    suggestionsFooter="Só cidades dos clientes da empresa."
                    placeholder="Digite a cidade e escolha na lista"
                    strict
                    max={200}
                    disabled={disabled}
                />
            </div>
        </>
    )
}
