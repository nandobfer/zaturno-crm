"use client"

import { Building2, Car, Factory, ShoppingCart, Sprout, Store, Tractor, Truck, Warehouse, Wheat, type LucideIcon } from "lucide-react"
import { DynamicIcon } from "lucide-react/dynamic"
import { cn } from "@/lib/utils"
import { resolveCompanyIconName, type LucideIconName } from "@/lib/companies/identity"

/** Os ícones dos apelidos antigos (os mais usados) saem estáticos: aparecem sem esperar o carregamento. */
const STATIC_ICONS: Partial<Record<LucideIconName, LucideIcon>> = {
    "building-2": Building2,
    store: Store,
    car: Car,
    truck: Truck,
    tractor: Tractor,
    sprout: Sprout,
    wheat: Wheat,
    warehouse: Warehouse,
    factory: Factory,
    "shopping-cart": ShoppingCart,
}

interface CompanyIconGlyphProps {
    /** Ícone do cadastro (apelido antigo ou nome do lucide); ausente ou desconhecido = prédio. */
    icone?: string | null
    className?: string
}

/**
 * Ícone do CRM (ZC-22): qualquer ícone do lucide, carregado sob demanda. Enquanto carrega, ocupa o mesmo espaço
 * (sem pulo de layout). Decorativo: o nome vem ao lado.
 */
export function CompanyIconGlyph({ icone, className }: CompanyIconGlyphProps) {
    const name = resolveCompanyIconName(icone)
    const Static = STATIC_ICONS[name]
    if (Static) return <Static className={className} aria-hidden data-icon-name={name} />
    return (
        <DynamicIcon
            name={name}
            className={className}
            aria-hidden
            data-icon-name={name}
            fallback={() => <span aria-hidden className={cn("inline-block shrink-0", className)} />}
        />
    )
}
