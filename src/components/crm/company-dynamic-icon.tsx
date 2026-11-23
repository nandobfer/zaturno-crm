"use client"

import { Building2 } from "lucide-react"
import { DynamicIcon } from "lucide-react/dynamic"
import { resolveCompanyIconName } from "@/lib/companies/icon-catalog"

/**
 * Pedaço carregado sob demanda pelo `CompanyIconGlyph` (ZC-22): valida o nome contra a lista do lucide e desenha
 * com o `DynamicIcon`. Nome desconhecido vira o prédio.
 */
export function CompanyDynamicIcon({ icone, className }: { icone: string; className?: string }) {
    const name = resolveCompanyIconName(icone)
    if (name !== icone) return <Building2 className={className} aria-hidden data-icon-name="building-2" />
    return <DynamicIcon name={name} className={className} aria-hidden data-icon-name={name} fallback={() => null} />
}
