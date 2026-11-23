import { LUCIDE_ICON_NAMES, type LucideIconName } from "./lucide-icon-names"

/**
 * Identidade do CRM além da cor e do logo (#189): ícone, descrição, fundo do menu e capa do cartão do hub.
 * Módulo puro (cliente e servidor), sem componentes: o desenho do ícone fica em `CompanyIconGlyph`.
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
export type { LucideIconName }
/** Ícone do CRM (ZC-22): um apelido antigo ou o nome (kebab-case) de qualquer ícone do lucide. */
export type CompanyIcon = LegacyCompanyIcon | LucideIconName

export const DEFAULT_COMPANY_ICON: CompanyIcon = "predio"
/** Ícone desenhado quando o valor gravado é desconhecido (cadastro antigo ou ícone removido do lucide). */
export const FALLBACK_COMPANY_ICON_NAME: LucideIconName = "building-2"

const LUCIDE_NAMES: ReadonlySet<string> = new Set(LUCIDE_ICON_NAMES)

export function isLegacyCompanyIcon(value: string): value is LegacyCompanyIcon {
    return Object.hasOwn(LEGACY_COMPANY_ICONS, value)
}

export function isLucideIconName(value: string): value is LucideIconName {
    return LUCIDE_NAMES.has(value)
}

/** Valor aceito no cadastro: apelido antigo ou nome de ícone do lucide. */
export function isCompanyIconId(value: unknown): value is CompanyIcon {
    return typeof value === "string" && (isLegacyCompanyIcon(value) || isLucideIconName(value))
}

/** Nome do lucide a desenhar: apelido vira o ícone dele; valor desconhecido (ou ausente) vira o prédio. */
export function resolveCompanyIconName(id: string | null | undefined): LucideIconName {
    if (!id) return FALLBACK_COMPANY_ICON_NAME
    if (isLegacyCompanyIcon(id)) return LEGACY_COMPANY_ICONS[id].name
    return isLucideIconName(id) ? id : FALLBACK_COMPANY_ICON_NAME
}

/** Fundo do menu lateral para quem usa o tema Padrão. */
export const COMPANY_MENUS = ["marca", "escuro", "claro"] as const
export type CompanyMenu = (typeof COMPANY_MENUS)[number]
export const COMPANY_MENU_LABELS: Record<CompanyMenu, string> = { marca: "Marca", escuro: "Escuro", claro: "Claro" }

export const COMPANY_DESCRIPTION_MAX = 80

/** Capa do cartão do hub: JPG, PNG ou WebP até 2 MB, mínimo 1200 × 400 px, proporção 3:1. */
export const COVER_MAX_BYTES = 2 * 1024 * 1024
export const COVER_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
export const COVER_MIN_WIDTH = 1200
export const COVER_MIN_HEIGHT = 400
export const COVER_RATIO = 3
export const COVER_TYPE_MESSAGE = "Envie uma imagem JPG, PNG ou WebP de até 2 MB"
export const COVER_SIZE_MESSAGE = "A capa precisa ter pelo menos 1200 × 400 px"

/** Imagem fora de 3:1 (2% de folga) pede o ajuste de enquadramento antes de salvar. */
export function coverNeedsFraming(width: number, height: number): boolean {
    return Math.abs(width / height - COVER_RATIO) > COVER_RATIO * 0.02
}

/** Evento de tempo real: cor, logo, nome, descrição, ícone, capa ou fundo do menu mudaram (payload: `companyId`). */
export const COMPANY_IDENTITY_UPDATED_EVENT = "company-identity-updated"
