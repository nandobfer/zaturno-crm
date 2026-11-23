import type { LucideIconName } from "./lucide-icon-names"

/**
 * Apelidos dos ícones da empresa (ZC-22), sem a lista dos 2 mil nomes do lucide: o desenho do ícone na casca
 * (`CompanyIconGlyph`) importa só isto, e a lista e o mapa de carregamento ficam fora do pacote do menu.
 */

/**
 * Ícones do cadastro antes da ZC-22 (ids em português), aceitos como apelidos dos ícones do lucide: cadastros
 * antigos continuam válidos sem migração e o padrão continua `predio`.
 */
export const LEGACY_COMPANY_ICONS = {
    predio: { name: "building-2", label: "Prédio" },
    loja: { name: "store", label: "Loja" },
    carro: { name: "car", label: "Carro" },
    caminhao: { name: "truck", label: "Caminhão" },
    trator: { name: "tractor", label: "Trator" },
    broto: { name: "sprout", label: "Broto" },
    trigo: { name: "wheat", label: "Trigo" },
    armazem: { name: "warehouse", label: "Armazém" },
    fabrica: { name: "factory", label: "Fábrica" },
    carrinho: { name: "shopping-cart", label: "Carrinho de compras" },
} as const satisfies Record<string, { name: LucideIconName; label: string }>

export type LegacyCompanyIcon = keyof typeof LEGACY_COMPANY_ICONS

/** Ícone desenhado quando o valor gravado é desconhecido (cadastro antigo ou ícone removido do lucide). */
export const FALLBACK_COMPANY_ICON_NAME: LucideIconName = "building-2"

export function isLegacyCompanyIcon(value: string): value is LegacyCompanyIcon {
    return Object.hasOwn(LEGACY_COMPANY_ICONS, value)
}
