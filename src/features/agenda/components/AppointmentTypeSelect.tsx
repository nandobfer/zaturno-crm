"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getColor } from "@/lib/constants/color-palette"
import { InDevelopmentBadge } from "@/features/layout/components/ModulePlaceholder"
import type { AppointmentTypeDto } from "../types"

interface AppointmentTypeSelectProps {
    id: string
    types: readonly AppointmentTypeDto[]
    value: string
    onChange: (value: string) => void
    /** Tipo já gravado: continua aparecendo mesmo desativado. */
    currentType?: string | null
    invalid?: boolean
}

/** Tipos que podem ser escolhidos: os ativos (e o já gravado). Visita só fica ativa com Visitas ligado (issue #51). */
export function selectableTypes(types: readonly AppointmentTypeDto[], currentType?: string | null): AppointmentTypeDto[] {
    return types.filter((type) => type.ativo || type.id === currentType)
}

export function AppointmentTypeSelect({ id, types, value, onChange, currentType, invalid }: AppointmentTypeSelectProps) {
    return (
        <Select value={value || undefined} onValueChange={onChange}>
            <SelectTrigger id={id} aria-label="Tipo" aria-invalid={invalid || undefined} className="h-10 w-full">
                <SelectValue placeholder="Escolha o tipo" />
            </SelectTrigger>
            <SelectContent>
                {selectableTypes(types, currentType).map((type) => (
                    <SelectItem key={type.id} value={type.id} disabled={type.emDesenvolvimento} data-testid={`tipo-${type.id}`}>
                        <span className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: getColor(type.cor).hex }} aria-hidden />
                            {type.nome}
                            {type.emDesenvolvimento && <InDevelopmentBadge />}
                        </span>
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}
