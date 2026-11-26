"use client"

import { ColorTokenSelect } from "@/components/crm/color-token-select"
import type { ColorToken } from "@/lib/constants/color-palette"

interface RoleColorSelectProps {
    value: string
    onChange: (cor: ColorToken) => void
    disabled?: boolean
    /** Rótulo acessível do grupo (padrão: "Cor do perfil"); reutilizado nas classes do Classificador. */
    "aria-label"?: string
}

/** Cor do perfil: a grade compartilhada da paleta (aceita outro rótulo, ex.: classes do Classificador). */
export function RoleColorSelect({ "aria-label": ariaLabel = "Cor do perfil", ...props }: RoleColorSelectProps) {
    return <ColorTokenSelect {...props} aria-label={ariaLabel} />
}
