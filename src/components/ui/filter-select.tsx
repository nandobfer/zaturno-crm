"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const ALL = "__todos__"

/**
 * Filtro de escolha única com a opção "{rótulo}: todos" (valor vazio). Usado nas barras de filtro
 * em que cada filtro é um seletor curto (ex.: filtros do Agente Vendedor no dashboard).
 */
export function FilterSelect<T extends string>({ label, value, options, onChange }: { label: string; value: T | ""; options: ReadonlyArray<{ value: T; label: string }>; onChange: (value: T | "") => void }) {
    return (
        <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? "" : (next as T))}>
            <SelectTrigger aria-label={label} className="w-full">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={ALL}>{label}: todos</SelectItem>
                {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}
