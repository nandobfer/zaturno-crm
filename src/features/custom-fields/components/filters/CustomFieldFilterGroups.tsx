"use client"

import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { decodeFieldFilter, encodeFieldFilter, filterKindFor, type CustomFieldFilter } from "../../filters"
import type { CustomFieldDto } from "../../types"
import { CustomFieldFilterInput } from "./CustomFieldFilterInput"

/**
 * Largura mínima do grupo pelo tipo do controle, para nenhum filtro ficar espremido a ponto de
 * cortar o texto (ex.: "Todos | Preenchido | Vazio" precisa de mais espaço que uma lista).
 */
export function customFieldFilterGroupClass(def: Pick<CustomFieldDto, "tipo">): string {
    switch (filterKindFor(def.tipo)) {
        case "sim_nao":
        case "preenchido":
            return "min-w-[240px] flex-1 whitespace-nowrap"
        case "faixa":
            return def.tipo === "data" ? "min-w-[200px] flex-1" : "min-w-[220px] flex-1"
        default:
            return "min-w-[180px] flex-1"
    }
}

interface CustomFieldFilterGroupsProps {
    /** Campos personalizados marcados como filtro. */
    fields: CustomFieldDto[]
    /** Filtros codificados (`encodeFieldFilter`), como ficam na URL. */
    value: string[]
    onChange: (value: string[]) => void
}

/** Um `FilterGroup` por campo personalizado filtrável (Produtos e Clientes). */
export function CustomFieldFilterGroups({ fields, value, onChange }: CustomFieldFilterGroupsProps) {
    const decoded = value.map(decodeFieldFilter).filter((filter): filter is CustomFieldFilter => filter !== null)
    const setField = (chave: string, filter: CustomFieldFilter | null) => onChange([...decoded.filter((item) => item.chave !== chave), ...(filter ? [filter] : [])].map(encodeFieldFilter))
    return (
        <>
            {fields.map((def) => (
                <FilterGroup key={def.chave} label={def.rotulo} className={customFieldFilterGroupClass(def)}>
                    <CustomFieldFilterInput def={def} value={decoded.find((item) => item.chave === def.chave) ?? null} onChange={(filter) => setField(def.chave, filter)} />
                </FilterGroup>
            ))}
        </>
    )
}
