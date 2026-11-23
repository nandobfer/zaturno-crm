"use client"

import dynamic from "next/dynamic"
import { Building2, Car, Factory, ShoppingCart, Sprout, Store, Tractor, Truck, Warehouse, Wheat, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { FALLBACK_COMPANY_ICON_NAME, LEGACY_COMPANY_ICONS, isLegacyCompanyIcon } from "@/lib/companies/icon-aliases"

/** Os ícones dos apelidos antigos (os mais usados) saem estáticos: aparecem sem esperar o carregamento. */
const STATIC_ICONS: Partial<Record<string, LucideIcon>> = {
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

/**
 * Os demais ícones do lucide vêm num pedaço separado, carregado só quando aparece um deles: a casca (menu e selo, em
 * toda tela) não leva a lista dos 2 mil nomes nem o mapa de `import()` do `DynamicIcon`.
 */
const CompanyDynamicIcon = dynamic(() => import("./company-dynamic-icon").then((module) => module.CompanyDynamicIcon), {
    loading: () => null,
})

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
    const name = !icone ? FALLBACK_COMPANY_ICON_NAME : isLegacyCompanyIcon(icone) ? LEGACY_COMPANY_ICONS[icone].name : icone
    const Static = STATIC_ICONS[name]
    if (Static) return <Static className={className} aria-hidden data-icon-name={name} />
    return (
        <span aria-hidden className={cn("inline-flex shrink-0", className)}>
            <CompanyDynamicIcon icone={name} className={className} />
        </span>
    )
}
